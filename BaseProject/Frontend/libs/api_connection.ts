/*
 * Functions to connect to an external API to get the coordinates of agents
 *
 * Gilberto Echeverria
 * 2026-09-04
 */


'use strict';

import { randomColor } from '../libs/color.ts';
import { Object3DProgram } from './object3d_multi_shader';
import { Scene } from '../libs/scene_multi_shader.js';

// Define the agent server URI
const agent_server_uri = "http://localhost:8585/";

// Initialize arrays to store agents and obstacles
export const agents: Object3DProgram[] = [];
export const obstacles: Object3DProgram[] = [];
export const cityTiles: Object3DProgram[] = [];
export const streetCars: Object3DProgram[] = [];

// Define the data object to send to the server
const initData = {
    NAgents: 20,
    width: 28,
    height: 28
};


/* FUNCTIONS FOR THE INTERACTION WITH THE MESA SERVER */

/*
 * Initializes the agents model by sending a POST request to the agent server.
 */
export async function initAgentsModel() {
    try {
        // Send a POST request to the agent server to initialize the model
        let response = await fetch(agent_server_uri + "init", {
            method: 'POST',
            headers: { 'Content-Type':'application/json' },
            body: JSON.stringify(initData)
        });

        // Check if the response was successful
        if (response.ok) {
            // Parse the response as JSON and log the message
            let result = await response.json();
            console.log(result.message);
        }

    } catch (error) {
        // Log any errors that occur during the request
        console.log(error);
    }
}

/** Fetch the static map and create one colored tile for each map character. */
export async function getCityMap(scene: Scene, name: string) {
    const response = await fetch(agent_server_uri + "getMap");
    if (!response.ok) {
        throw new Error(`Could not load city map (${response.status})`);
    }

    const result: { rows: string[]; width: number; height: number } = await response.json();
    const tileColors: Record<string, [number, number, number, number]> = {
        '^': [0.24, 0.25, 0.28, 1],
        'v': [0.24, 0.25, 0.28, 1],
        '<': [0.24, 0.25, 0.28, 1],
        '>': [0.24, 0.25, 0.28, 1],
        '#': [0.38, 0.43, 0.35, 1],
        'S': [0.85, 0.18, 0.14, 1],
        's': [0.18, 0.72, 0.28, 1],
        'D': [0.95, 0.72, 0.18, 1],
    };

    result.rows.forEach((row, rowIndex) => {
        [...row].forEach((symbol, column) => {
            const tile = scene.duplicateObject(
                `${name}-${column}-${rowIndex}`,
                name,
                tileColors[symbol] ?? [0.22, 0.48, 0.24, 1],
            );
            const isBuilding = symbol === '#';
            const buildingHeight = 2 + ((column * 7 + rowIndex * 11) % 4);
            tile.transforms.s = isBuilding
                ? { x: 0.92, y: buildingHeight, z: 0.92 }
                : { x: 0.98, y: 0.06, z: 0.98 };
            tile.setPosition(
                column,
                isBuilding ? buildingHeight / 2 : 0,
                result.height - rowIndex - 1,
            );
            cityTiles.push(tile);
        });
    });

    // Put two temporary cube cars on the first horizontal street in the map.
    const streetRowIndex = result.rows.findIndex((row) => /[<>].*[<>]/.test(row));
    if (streetRowIndex >= 0) {
        const roadColumns = [...result.rows[streetRowIndex]]
            .map((symbol, column) => ({ symbol, column }))
            .filter(({ symbol }) => symbol === '<' || symbol === '>')
            .map(({ column }) => column);
        const carColumns: number[] = [];
        for (const column of roadColumns) {
            if (carColumns.length === 0 || column - carColumns[carColumns.length - 1] >= 3) {
                carColumns.push(column);
            }
            if (carColumns.length === 2) break;
        }

        carColumns.forEach((column, index) => {
            const car = scene.duplicateObject(
                `street-car-${index + 1}`,
                name,
                [1, 1, 1, 1],
            );
            car.transforms.s = { x: 0.65, y: 0.35, z: 0.42 };
            car.setPosition(column, 0.2, result.height - streetRowIndex - 1);
            streetCars.push(car);
        });
    }
}

/*
 * Retrieves the current positions of all agents from the agent server.
 */
export async function getAgents(
    scene: Scene,
    name: string,
) {
    try {
        // Send a GET request to the agent server to retrieve the agent positions
        let response = await fetch(agent_server_uri + "getAgents");

        // Check if the response was successful
        if (response.ok) {
            // Parse the response as JSON
            let result = await response.json();

            // Log the agent positions
            //console.log("getAgents positions: ", result.positions)

            // Check if the agents array is empty
            if (agents.length == 0) {
                // Create new agents and add them to the agents array
                for (const agent of result.positions) {
                    const newAgent = scene.duplicateObject(name + agent.id, name, randomColor());
                    newAgent.id = agent.id;
                    newAgent.setPosition(agent.x, agent.y, agent.z);
                    // Store the initial position
                    newAgent['oldPosArray'] = newAgent.posArray;
                    agents.push(newAgent);
                }
                // Log the agents array
                //console.log("Agents:", agents);

            } else {
                // Update the positions of existing agents
                for (const agent of result.positions) {
                    const current_agent = agents.find((object3d) => object3d.id == agent.id);

                    // Check if the agent exists in the agents array
                    if(current_agent != undefined){
                        // Update the agent's position
                        current_agent.oldPosArray = current_agent.posArray;
                        current_agent.setPosition(agent.x, agent.y, agent.z);
                    }

                    //console.log("OLD: ", current_agent.oldPosArray,
                    //            " NEW: ", current_agent.posArray);
                }
            }
        }

    } catch (error) {
        // Log any errors that occur during the request
        console.log(error);
    }
}

/*
 * Retrieves the current positions of all obstacles from the agent server.
 */
export async function getObstacles(
    scene: Scene,
    name: string,
) {
    try {
        // Send a GET request to the agent server to retrieve the obstacle positions
        let response = await fetch(agent_server_uri + "getObstacles");

        // Check if the response was successful
        if (response.ok) {
            // Parse the response as JSON
            let result = await response.json();

            // Create new obstacles and add them to the obstacles array
            for (const obstacle of result.positions) {
                const newObstacle = scene.duplicateObject(name + obstacle.id, name, randomColor());
                newObstacle.id = obstacle.id;
                newObstacle.setPosition(obstacle.x, obstacle.y, obstacle.z);
                obstacles.push(newObstacle);
            }
            // Log the obstacles array
            //console.log("Obstacles:", obstacles);
        }

    } catch (error) {
        // Log any errors that occur during the request
        console.log(error);
    }
}

/*
 * Updates the agent positions by sending a request to the agent server.
 */
export async function update(
    scene: Scene,
    name: string,
) {
    try {
        // Send a request to the agent server to update the agent positions
        let response = await fetch(agent_server_uri + "update");

        // Check if the response was successful
        if (response.ok) {
            // Retrieve the updated agent positions
            await getAgents(scene, name);
            // Log a message indicating that the agents have been updated
            //console.log("Updated agents");
        }

    } catch (error) {
        // Log any errors that occur during the request
        console.log(error);
    }
}
