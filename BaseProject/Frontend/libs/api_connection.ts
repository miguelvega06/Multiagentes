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
// Traffic lights by cell "x,z", to update their state from the server
export const trafficLightsByCell = new Map<string, Object3DProgram>();

// Names of the model templates registered in the scene
// Building models: the objects ('o' names) inside New_York_Buildings.obj.
// Each one is loaded as the model `building-<name>` in random_agents.ts
export const NY_GENERIC = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6',
                           'g1', 'g2', 'g3', 'g4', 'g5', 'g6'];
export const NY_LANDMARKS = ['emp_state._final', 'christler', 'flatiron', 'woolworth',
                             'metlife', 'new_york_times', 'tower_one'];
export const buildingModel = (name: string) => `building-${name}`;
// Model of each building cell, picked from this list. A name that appears
// more times shows up more often: generic buildings 3 times each,
// landmarks once (they are also the ones with the most triangles)
const BUILDING_CHOICES = [...NY_GENERIC, ...NY_GENERIC, ...NY_GENERIC, ...NY_LANDMARKS];
// Scale of the New York models, the same for all so their heights compare
// like the real ones. A model too wide for its cell is made smaller.
const NY_SCALE = 1.2;
export const TRAFFIC_LIGHT_MODEL = 'trafficLight';
export const CAR_MODEL = 'car';
export const BULB_MODEL = 'bulb';

// Bulb above each traffic light, by cell "x,z" (glows red or green)
export const trafficBulbsByCell = new Map<string, Object3DProgram>();

// Colors for the traffic light states
const RED_LIGHT: [number, number, number, number] = [1.0, 0.08, 0.05, 1];
const GREEN_LIGHT: [number, number, number, number] = [0.1, 1.0, 0.25, 1];

// Height of the bulb and of the point light above the street
const BULB_HEIGHT = 1.35;
const POINT_LIGHT_HEIGHT = 1.0;
export const MAX_POINT_LIGHTS = 64;  // must match the shaders

/** Update a traffic light (model + bulb) to the given state. */
function setTrafficLightState(key: string, green: boolean): void {
    const model = trafficLightsByCell.get(key);
    if (model) {
        model.lightState = green ? 1 : 0;
    }
    const bulb = trafficBulbsByCell.get(key);
    if (bulb) {
        bulb.color = green ? [...GREEN_LIGHT] : [...RED_LIGHT];
    }
}

/*
 * Arrays for the point light uniforms of the shaders: one red or green
 * light above every traffic light. intensity scales the light color.
 */
export function getTrafficPointLights(intensity: number) {
    const positions = new Float32Array(MAX_POINT_LIGHTS * 3);
    const colors = new Float32Array(MAX_POINT_LIGHTS * 4);
    let count = 0;
    for (const [key, model] of trafficLightsByCell) {
        if (count >= MAX_POINT_LIGHTS) break;
        const [x, z] = key.split(',').map(Number);
        const color = model.lightState === 1 ? GREEN_LIGHT : RED_LIGHT;
        positions.set([x, POINT_LIGHT_HEIGHT, z], count * 3);
        colors.set([color[0] * intensity, color[1] * intensity, color[2] * intensity, 1], count * 4);
        count++;
    }
    return { count, positions, colors };
}

// Bounding box of each loaded model, used to fit it inside a map cell
export interface ModelBounds {
    min: [number, number, number];
    max: [number, number, number];
}
export const modelBounds: Record<string, ModelBounds> = {};

/** Compute and store the bounding box of a model from its vertex positions. */
export function registerModelBounds(name: string, positions: number[]): void {
    const min: [number, number, number] = [Infinity, Infinity, Infinity];
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < positions.length; i += 3) {
        for (let axis = 0; axis < 3; axis++) {
            min[axis] = Math.min(min[axis], positions[i + axis]);
            max[axis] = Math.max(max[axis], positions[i + axis]);
        }
    }
    modelBounds[name] = { min, max };
}

/*
 * Place a model so that it is centered on the cell (x, z), resting on the
 * ground, with the given footprint (X/Z) and height (Y) in world units.
 * Pass footprint = null to scale X/Z with the same factor as Y (keep proportions).
 */
function fitModelToCell(
    object: Object3DProgram,
    modelName: string,
    x: number,
    z: number,
    footprint: number | null,
    height: number,
): void {
    const bounds = modelBounds[modelName];
    const size = bounds.max.map((value, axis) => value - bounds.min[axis]);
    const center = bounds.max.map((value, axis) => (value + bounds.min[axis]) / 2);

    const sy = height / size[1];
    const sx = footprint === null ? sy : footprint / size[0];
    const sz = footprint === null ? sy : footprint / size[2];

    object.transforms.s = { x: sx, y: sy, z: sz };
    // Shift so the model's center is on the cell and its base is at y = 0
    object.setPosition(
        x - center[0] * sx,
        -bounds.min[1] * sy,
        z - center[2] * sz,
    );
}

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
        // Traffic light cells are just road: the light shows the state
        'S': [0.24, 0.25, 0.28, 1],
        's': [0.24, 0.25, 0.28, 1],
    };

    result.rows.forEach((row, rowIndex) => {
        [...row].forEach((symbol, column) => {
            const z = result.height - rowIndex - 1;

            if (symbol === '#' || symbol === 'D') {
                // Buildings: the textured building model, with a varied height.
                // Destinations (D) are drawn as buildings too: the cars
                // "enter" the building when they arrive
                // The model depends only on the position, so the city looks
                // the same every time the page loads
                const hash = ((column * 73856093) ^ (rowIndex * 19349663)) >>> 0;
                const model = buildingModel(BUILDING_CHOICES[hash % BUILDING_CHOICES.length]);
                const building = scene.duplicateObject(
                    `${model}-${column}-${rowIndex}`,
                    model,
                );
                // Keep the model's proportions; shrink it only if it is
                // wider than the cell
                const bounds = modelBounds[model];
                const [sx, sy, sz] = bounds.max.map((v, axis) => v - bounds.min[axis]);
                const scale = Math.min(NY_SCALE, 0.92 / Math.max(sx, sz));
                fitModelToCell(building, model, column, z, null, scale * sy);
                cityTiles.push(building);
                return;
            }

            // Every other cell gets a flat colored floor tile
            const tile = scene.duplicateObject(
                `${name}-${column}-${rowIndex}`,
                name,
                tileColors[symbol] ?? [0.22, 0.48, 0.24, 1],
            );
            tile.transforms.s = { x: 0.98, y: 0.06, z: 0.98 };
            tile.setPosition(column, 0, z);
            cityTiles.push(tile);

            if (symbol === 'S' || symbol === 's') {
                // Traffic lights: the model on top of the road tile,
                // keeping the original proportions
                const trafficLight = scene.duplicateObject(
                    `${TRAFFIC_LIGHT_MODEL}-${column}-${rowIndex}`,
                    TRAFFIC_LIGHT_MODEL,
                );
                fitModelToCell(trafficLight, TRAFFIC_LIGHT_MODEL, column, z, null, 1.2);
                trafficLightsByCell.set(`${column},${z}`, trafficLight);
                cityTiles.push(trafficLight);

                // A bulb on top that glows with the color of the light
                const bulb = scene.duplicateObject(
                    `${BULB_MODEL}-${column}-${rowIndex}`,
                    BULB_MODEL,
                );
                bulb.transforms.s = { x: 0.18, y: 0.18, z: 0.18 };
                bulb.setPosition(column, BULB_HEIGHT, z);
                trafficBulbsByCell.set(`${column},${z}`, bulb);
                cityTiles.push(bulb);

                // Initial state as in the backend: 'S' starts red, 's' green
                setTrafficLightState(`${column},${z}`, symbol === 's');
            }
        });
    });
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
            const seen = new Set<string>();

            for (const agent of result.positions) {
                seen.add(agent.id);
                const current_agent = agents.find((object3d) => object3d.id == agent.id);

                if (current_agent === undefined) {
                    // New car: create it from the model template
                    const newAgent = scene.duplicateObject(name + agent.id, name);
                    newAgent.id = agent.id;
                    newAgent.setPosition(agent.x, 0, agent.z);
                    // No previous position yet: don't animate from anywhere
                    newAgent.oldPosArray = newAgent.posArray;
                    newAgent.direction = [agent.dx ?? 1, agent.dz ?? 0];
                    newAgent.oldDirection = newAgent.direction;
                    newAgent.isNew = true;
                    agents.push(newAgent);
                } else {
                    // Existing car: remember where it was and where it was
                    // facing, to interpolate position and rotation
                    current_agent.oldPosArray = current_agent.posArray;
                    current_agent.oldDirection = current_agent.direction;
                    current_agent.isNew = false;
                    current_agent.setPosition(agent.x, 0, agent.z);
                    current_agent.direction = [agent.dx ?? 1, agent.dz ?? 0];
                }
            }

            // Cars that are no longer in the server reached their destination
            for (let i = agents.length - 1; i >= 0; i--) {
                if (!seen.has(agents[i].id)) {
                    scene.removeObject(name + agents[i].id);
                    agents.splice(i, 1);
                }
            }
        }

    } catch (error) {
        // Log any errors that occur during the request
        console.log(error);
    }
}

/*
 * Retrieves the state (green / red) of every traffic light.
 */
export async function getTrafficLights() {
    try {
        const response = await fetch(agent_server_uri + "getTrafficLights");
        if (response.ok) {
            const result = await response.json();
            for (const light of result.positions) {
                setTrafficLightState(`${light.x},${light.z}`, light.state);
            }
        }
    } catch (error) {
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
/*
 * Show the step and the number of cars (created, driving, arrived) in the header (#stats).
 * Cars only leave when they arrive, so the ones driving are spawned - arrived.
 */
function showStats(result: { currentStep: number, running: boolean,
                             carsSpawned: number, carsArrived: number }) {
    const stats = document.getElementById("stats");
    if (!stats) return;
    const driving = result.carsSpawned - result.carsArrived;
    stats.textContent = `Paso ${result.currentStep} · ` +
        `Coches creados: ${result.carsSpawned} · ` +
        `Coches circulando: ${driving} · Llegaron: ${result.carsArrived}` +
        (result.running ? "" : " · Terminó: la ciudad está llena");
}

export async function update(
    scene: Scene,
    name: string,
): Promise<boolean> {
    try {
        // Send a request to the agent server to update the agent positions
        let response = await fetch(agent_server_uri + "update");

        // Check if the response was successful
        if (response.ok) {
            const result = await response.json();
            showStats(result);
            // Retrieve the updated agent positions and traffic light states
            // Ask for both at the same time, so the update takes less
            await Promise.all([getAgents(scene, name), getTrafficLights()]);
            if (!result.running) {
                console.log(`Simulation finished: no more cars fit. ` +
                    `Spawned ${result.carsSpawned}, arrived ${result.carsArrived}.`);
            }
            return result.running;
        }

    } catch (error) {
        // Log any errors that occur during the request
        console.log(error);
    }
    return true;
}
