# TC2008B. Sistemas Multiagentes y Gráficas Computacionales
# Python flask server to interact with webGL.
# Octavio Navarro. 2024

import os
import json
import requests
from pathlib import Path
from flask import Flask, request, jsonify
from flask_cors import CORS, cross_origin
from traffic_base.agent import *
from traffic_base.model import CityModel

# Size of the board:
number_agents = 10
width = 28
height = 28
cityModel = None
currentStep = 0

#CONTEST_URL = "http://localhost:5000/api/"
CONTEST_YEAR = 2026          
CONTEST_CLASSROOM = 322      
CONTEST_TEAM = "Equipo 1"    

# This application will be used to interact with WebGL
app = Flask("Traffic example")
cors = CORS(app, origins=["http://localhost"])


# This route will be used to send the parameters of the simulation to the server.
# The servers expects a POST request with the parameters in a.json.
@app.route("/init", methods=["GET", "POST"])
@cross_origin()
def initModel():
    global currentStep, cityModel, number_agents, width, height

    if request.method == "POST":
        try:
            number_agents = int(request.json.get("NAgents"))
            width = int(request.json.get("width"))
            height = int(request.json.get("height"))
            currentStep = 0

        except Exception as e:
            print(e)
            return jsonify({"message": "Error initializing the model"}), 500

    print(f"Model parameters:{number_agents, width, height}")

    # Create the model using the parameters sent by the application
    cityModel = CityModel(number_agents)

    # Return a message to saying that the model was created successfully
    return jsonify(
        {"message": f"Parameters recieved, model initiated.\nSize: {width}x{height}"}
    )


@app.route("/getMap", methods=["GET"])
@cross_origin()
def getMap():
    """Return the city layout as rows of map symbols for the WebGL client."""
    map_path = Path(__file__).parent / "city_files" / "2026_base.txt"
    with map_path.open(encoding="utf-8") as map_file:
        rows = [line.rstrip("\r\n") for line in map_file]

    return jsonify({"rows": rows, "width": len(rows[0]), "height": len(rows)})


# This route will be used to get the positions of the agents
@app.route("/getAgents", methods=["GET"])
@cross_origin()
def getAgents():
    global cityModel

    if request.method == "GET":
        # Get the positions of the agents and return them to WebGL in JSON.json.t.
        # Note that the positions are sent as a list of dictionaries, where each dictionary has the id and position of an agent.
        # The y coordinate is set to 1, since the agents are in a 3D world. The z coordinate corresponds to the row (y coordinate) of the grid in mesa.
        try:
            agentCells = cityModel.grid.all_cells.select(
                lambda cell: any(isinstance(obj, Car) for obj in cell.agents)
            ).cells
            # print(f"CELLS: {agentCells}")

            agents = [
                (cell.coordinate, agent)
                for cell in agentCells
                for agent in cell.agents
                if isinstance(agent, Car)
            ]
            # print(f"AGENTS: {agents}")

            # dx / dz: direction of the last movement, to orient the car model
            agentPositions = [
                {
                    "id": str(a.unique_id),
                    "x": coordinate[0],
                    "y": 1,
                    "z": coordinate[1],
                    "dx": a.direction[0],
                    "dz": a.direction[1],
                }
                for (coordinate, a) in agents
            ]
            # print(f"AGENT POSITIONS: {agentPositions}")

            return jsonify({"positions": agentPositions})
        except Exception as e:
            print(e)
            return jsonify({"message": "Error with the agent positions"}), 500


# This route will be used to get the positions of the obstacles
@app.route("/getObstacles", methods=["GET"])
@cross_origin()
def getObstacles():
    global cityModel

    if request.method == "GET":
        try:
            # Get the positions of the obstacles and return them to WebGL in JSON.json.t.
            # Same as before, the positions are sent as a list of dictionaries, where each dictionary has the id and position of an obstacle.

            obstacleCells = cityModel.grid.all_cells.select(
                lambda cell: any(isinstance(obj, Obstacle) for obj in cell.agents)
            )
            # print(f"CELLS: {agentCells}")

            agents = [
                (cell.coordinate, agent)
                for cell in obstacleCells
                for agent in cell.agents
                if isinstance(agent, Obstacle)
            ]
            # print(f"AGENTS: {agents}")

            obstaclePositions = [
                {"id": str(a.unique_id), "x": coordinate[0], "y": 1, "z": coordinate[1]}
                for (coordinate, a) in agents
            ]
            # print(f"OBSTACLE POSITIONS: {obstaclePositions}")

            return jsonify({"positions": obstaclePositions})
        except Exception as e:
            print(e)
            return jsonify({"message": "Error with obstacle positions"}), 500


# This route returns the position and state (green = True) of every traffic light
@app.route("/getTrafficLights", methods=["GET"])
@cross_origin()
def getTrafficLights():
    global cityModel

    try:
        lights = [
            {
                "id": str(light.unique_id),
                "x": light.cell.coordinate[0],
                "z": light.cell.coordinate[1],
                "state": light.state,
            }
            for light in cityModel.traffic_lights
        ]
        return jsonify({"positions": lights})
    except Exception as e:
        print(e)
        return jsonify({"message": "Error with traffic light positions"}), 500


# This route will be used to update the model
@app.route("/update", methods=["GET"])
@cross_origin()
def updateModel():
    global currentStep, cityModel
    if request.method == "GET":
        try:
            # Update the model and return a message to WebGL saying that the model was updated successfully
            # Once the city is full the simulation stops advancing
            if cityModel.running:
                cityModel.step()
                currentStep += 1
            return jsonify(
                {
                    "message": f"Model updated to step {currentStep}.",
                    "currentStep": currentStep,
                    "running": cityModel.running,
                    "carsSpawned": cityModel.cars_spawned,
                    "carsArrived": cityModel.cars_arrived,
                }
            )
        except Exception as e:
            print(e)
            return jsonify({"message": "Error during step."}), 500


# This route sends the current results to the contest API
@app.route("/sendAttempt", methods=["GET", "POST"])
@cross_origin()
def sendAttempt():
    data = {
        "year": CONTEST_YEAR,
        "classroom": CONTEST_CLASSROOM,
        "name": CONTEST_TEAM,
        "current_cars": cityModel.cars_spawned - cityModel.cars_arrived,
        "total_arrived": cityModel.cars_arrived,
        "total_spawned": cityModel.cars_spawned,
    }
    headers = {"Content-Type": "application/json"}

    try:
        response = requests.post(CONTEST_URL + "validate_attempt",
                                 data=json.dumps(data), headers=headers)
        print("Request successful" if response.status_code == 200 else "Request failed",
              "Status code:", response.status_code)
        print("Response:", response.json())
        return jsonify({"sent": data, "status": response.status_code,
                        "response": response.json()})
    except Exception as e:
        # e.g. the contest server is not running
        print("Could not send the attempt:", e)
        return jsonify({"sent": data, "error": str(e)}), 502


if __name__ == "__main__":
    # Run the flask server in port 8585
    host = os.environ.get("FLASK_HOST", "localhost")
    port = int(os.environ.get("FLASK_PORT", "8585"))
    debug = os.environ.get("FLASK_DEBUG", "true").lower() in ("1", "true", "yes")
    app.run(host=host, port=port, debug=debug)
