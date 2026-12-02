/*
 * Drawing multiple objects to represent the agents from the Python server
 * Using the custom Object3D class.
 *
 * The scene shows colored cubes.
 *
 * Requires running the server from the TC2008B repo:
 * TC2008B/BaseProject/Backend/agents_server.py
 *
 * Gilberto Echeverria
 * 2026-09-04
 */


'use strict';

import * as twgl from 'twgl-base.js';
import GUI from 'lil-gui';
import { M4, V3, type Mat4, type Vec3 } from '../libs/3d-lib';
import { Scene } from '../libs/scene_multi_shader.js';
import { randomColor } from '../libs/color.ts';
import { Object3DProgram } from '../libs/object3d_multi_shader.ts';
import { Camera3D } from '../libs/camera3d.ts';
import { Light3D } from '../libs/light3d.ts';
import { cubeFaceColors } from '../libs/shapes.ts';

// Functions and arrays for the communication with the API
import { agents, obstacles, cityTiles, initAgentsModel,
         update, getAgents, getCityMap, registerModelBounds, modelBounds,
         BUILDING_MODEL, TRAFFIC_LIGHT_MODEL, CAR_MODEL, BULB_MODEL,
         getTrafficPointLights } from '../libs/api_connection.js';
import { ObjLoader, type ObjArrays } from '../libs/obj_loader.ts';

// Define the shader code, using GLSL 3.00
import vsPhongGLSL from '../assets/shaders/vs_phong.glsl?raw';
import fsPhongGLSL from '../assets/shaders/fs_phong.glsl?raw';
import vsPhongTexGLSL from '../assets/shaders/vs_phong_tex.glsl?raw';
import fsPhongTexGLSL from '../assets/shaders/fs_phong_tex.glsl?raw';
import vsPhongColorGLSL from '../assets/shaders/vs_phong_vcolor.glsl?raw';
import fsPhongColorGLSL from '../assets/shaders/fs_phong_vcolor.glsl?raw';
import vsEmissiveGLSL from '../assets/shaders/vs_emissive.glsl?raw';
import fsEmissiveGLSL from '../assets/shaders/fs_emissive.glsl?raw';

// 3D models for the city
import buildingObj from '../assets/models/building/NightBuilding_v1_1.obj?raw';
import buildingTextureUrl from '../assets/models/building/Building_Side.png';
import trafficLightObj from '../assets/models/traffic_light/traffic_light.obj?raw';
import trafficLightMtl from '../assets/models/traffic_light/traffic_light.mtl?raw';
import carObj from '../assets/models/car/car.obj?raw';
import carMtl from '../assets/models/car/car.mtl?raw';

// Length of a car in world units (one map cell = 1)
const CAR_LENGTH = 0.8;
// The car model points to +X. If the cars look like they drive backwards,
// change this to Math.PI
const CAR_HEADING_OFFSET = 0;

class APIConnectionScene extends Scene {

    // Variable for the scene settings
    settings = {
        // Speed in degrees
        rotationSpeed: {
            x: 10,
            y: 10,
            z: 10,
        },
        updateDelay: 1000,
        // Brightness of the red / green light around each traffic light
        trafficLightIntensity: 6,
    };

    // Duration of the animation in milliseconds
    camera: Camera3D;
    object: Object3DProgram;
    light: Light3D;
    elapsed: number = 0;
    // Becomes false when the server says no more cars fit in the city
    running: boolean = true;
    // True while waiting for the server to answer an update
    updating: boolean = false;

    constructor(gl: WebGL2RenderingContext) {
        super(gl, {
            phong: {vs: vsPhongGLSL, fs: fsPhongGLSL},
            phongTex: {vs: vsPhongTexGLSL, fs: fsPhongTexGLSL},
            phongColor: {vs: vsPhongColorGLSL, fs: fsPhongColorGLSL},
            emissive: {vs: vsEmissiveGLSL, fs: fsEmissiveGLSL},
        });

        // Configure the camera for this scene
        this.camera = new Camera3D(
            0,              // ID
            45,             // Distance to target
            4,              // Azimut
            0.8,              // Elevation
            [0, 0, 10],
            [0, 0, 0]);
        // Place the camera in a different position, where it can view the scene
        this.camera.panOffset = [17, 0, 17];
        // Make the camera respond to keyboard events
        this.camera.setupControls();

        this.light = new Light3D(
            0,
            [17, 22, 17],
            [0.35, 0.35, 0.35, 1],
            [0.8, 0.8, 0.8, 1],
            [0.25, 0.25, 0.25, 1],
        );

        // Create a base cube object to be replicated in the scene
        this.object = this.addObject('cube', 'phong', cubeFaceColors(0.5), randomColor());

        // Building model: uses a single texture for the whole model
        const buildingArrays: ObjArrays = new ObjLoader().loadObj(buildingObj);
        registerModelBounds(BUILDING_MODEL, buildingArrays.a_position.data);
        const building = this.addObject(BUILDING_MODEL, 'phongTex', buildingArrays, [1, 1, 1, 1]);
        building.shininess = 20;
        building.texture = twgl.createTexture(gl, {
            min: gl.LINEAR_MIPMAP_LINEAR,
            mag: gl.LINEAR,
            flipY: true,
            src: buildingTextureUrl,
        });

        // Traffic light model: colors come from the MTL file (per vertex)
        const trafficLoader = new ObjLoader();
        trafficLoader.loadMtl(trafficLightMtl);
        const trafficArrays: ObjArrays = trafficLoader.loadObj(trafficLightObj);
        registerModelBounds(TRAFFIC_LIGHT_MODEL, trafficArrays.a_position.data);
        const trafficLight = this.addObject(TRAFFIC_LIGHT_MODEL, 'phongColor', trafficArrays, [1, 1, 1, 1]);
        trafficLight.shininess = 30;

        // Bulb shown on top of every traffic light (a small glowing cube)
        this.addObject(BULB_MODEL, 'emissive', cubeFaceColors(0.5), [1, 0, 0, 1]);

        // Car model: colors come from the MTL file (per vertex)
        const carLoader = new ObjLoader();
        carLoader.loadMtl(carMtl);
        const carArrays: ObjArrays = carLoader.loadObj(carObj);
        registerModelBounds(CAR_MODEL, carArrays.a_position.data);
        const car = this.addObject(CAR_MODEL, 'phongColor', carArrays, [1, 1, 1, 1]);
        car.shininess = 60;
    }

    prepareObject(object: Object3DProgram, viewProjectionMatrix: Mat4): void {
        // Get the WebGL context and program info

        // Prepare the vector for translation and scale
        const v3_tra: Vec3 = object.posArray;
        const v3_sca: Vec3 = object.scaArray;

        // Create the individual transform matrices
        const scaMat: Mat4 = M4.scale(v3_sca);
        const rotXMat: Mat4 = M4.rotationX(object.transforms.rr.x);
        const rotYMat: Mat4 = M4.rotationY(object.transforms.rr.y);
        const rotZMat: Mat4 = M4.rotationZ(object.transforms.rr.z);
        const traMat: Mat4 = M4.translation(v3_tra);

        // Create the composite matrix with all transformations
        let transforms: Mat4 = M4.identity();
        transforms = M4.multiply(scaMat, transforms);
        transforms = M4.multiply(rotXMat, transforms);
        transforms = M4.multiply(rotYMat, transforms);
        transforms = M4.multiply(rotZMat, transforms);
        transforms = M4.multiply(traMat, transforms);

        this.drawWithTransforms(object, transforms, viewProjectionMatrix);
    }

    /*
     * Cars: placed with their own transformation matrix, so they can be
     * centered on the cell, rotated towards where they drive, and moved
     * smoothly between two simulation steps.
     */
    prepareCar(object: Object3DProgram, viewProjectionMatrix: Mat4): void {
        const bounds = modelBounds[CAR_MODEL];
        const length = bounds.max[0] - bounds.min[0];

        // Fraction of the time between two server updates that has passed
        const t = Math.min(this.elapsed / this.settings.updateDelay, 1);
        // Smoothstep: starts and ends softly, for turning and growing in
        const ease = t * t * (3 - 2 * t);

        // A new car grows in during its first step (never exactly 0: a zero
        // scale can't be inverted for the normal matrix)
        const scale = CAR_LENGTH / length * (object.isNew ? 0.05 + 0.95 * ease : 1);
        // (oldPosArray is declared with the V3 class type, but holds a Vec3)
        const from = object.oldPosArray as unknown as Vec3;
        const to: Vec3 = object.posArray;
        const x = from[0] + (to[0] - from[0]) * t;
        const z = from[2] + (to[2] - from[2]) * t;

        // Rotation around Y so the front of the car (+X) faces the direction
        // Turn gradually from the old direction to the new one, the short way
        const [odx, odz] = object.oldDirection;
        const [dx, dz] = object.direction;
        const fromAngle = Math.atan2(-odz, odx);
        let turn = Math.atan2(-dz, dx) - fromAngle;
        if (turn > Math.PI) turn -= 2 * Math.PI;
        if (turn < -Math.PI) turn += 2 * Math.PI;
        const angle = fromAngle + turn * ease + CAR_HEADING_OFFSET;

        // 1. Move the model so its center is at the origin and it rests on y = 0
        // 2. Scale it to the right size   3. Rotate it   4. Move it to the cell
        const centerMat = M4.translation(V3.create(
            -(bounds.min[0] + bounds.max[0]) / 2,
            -bounds.min[1],
            -(bounds.min[2] + bounds.max[2]) / 2,
        ));
        const scaMat = M4.scale(V3.create(scale, scale, scale));
        const rotMat = M4.rotationY(angle);
        const traMat = M4.translation(V3.create(x, 0.03, z));

        let transforms: Mat4 = centerMat;
        transforms = M4.multiply(scaMat, transforms);
        transforms = M4.multiply(rotMat, transforms);
        transforms = M4.multiply(traMat, transforms);

        this.drawWithTransforms(object, transforms, viewProjectionMatrix);
    }

    /*
     * Common part: compute the matrices for the shaders and draw the object.
     */
    drawWithTransforms(object: Object3DProgram, transforms: Mat4, viewProjectionMatrix: Mat4): void {
        // Apply the projection to the final matrix for the
        // World-View-Projection
        const wvpMat: Mat4 = M4.multiply(viewProjectionMatrix, transforms);

        // The matrix to be used for normal transformations
        const normalMat = M4.transpose(M4.inverse(transforms));

        let uniforms = {
            u_world: transforms,
            u_worldViewProjection: wvpMat,
            u_worldInverseTransform: normalMat,
            u_ambientColor: object.color,
            u_diffuseColor: object.color,
            u_specularColor: object.color,
            u_shininess: object.shininess,
            u_texture: object.texture,
            u_lightState: object.lightState,
        }

        // Draw with the object's own geometry (cube, building, traffic light...)
        this.drawInstance(object, uniforms);
    }

    // Function to do the actual display of the scene
    async render(deltaTime: number): Promise<number> {
        const { gl } = this;

        // Clear the canvas
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        // Tell webgl to cull faces
        gl.enable(gl.CULL_FACE);
        gl.enable(gl.DEPTH_TEST);

        // Red / green point lights of the traffic lights
        const pointLights = getTrafficPointLights(this.settings.trafficLightIntensity);

        // Scene uniforms
        const globalUniforms = {
            u_numPointLights: pointLights.count,
            u_pointLightPosition: pointLights.positions,
            u_pointLightColor: pointLights.colors,
            u_viewWorldPosition: this.camera.posArray,
            u_lightWorldPosition: this.light.posArray,
            u_ambientLight: this.light.ambient,
            u_diffuseLight: this.light.diffuse,
            u_specularLight: this.light.specular,
        }
        // Set the global uniforms for all the programs used
        for (const [_name, program] of this.programs) {
            gl.useProgram(program.program);
            twgl.setUniforms(program, globalUniforms);
        }

        // Check for camera keys and update the camera position
        this.camera.checkKeys();
        const viewProjectionMatrix = this.camera.setupViewProjection(gl);

        this.renderObstacles(viewProjectionMatrix, deltaTime);
        this.renderCityMap(viewProjectionMatrix);
        this.renderAgents(viewProjectionMatrix, deltaTime);

        // Update the scene after the elapsed duration.
        // While waiting for the server the cars stay at their current
        // position, and the animation restarts (elapsed = 0) only when the
        // new positions have arrived. Resetting it before the answer made
        // the cars jump back one cell for a few frames.
        if (!this.updating) {
            this.elapsed += deltaTime;
        }
        if (this.running && !this.updating && this.elapsed >= this.settings.updateDelay) {
            this.updating = true;
            update(this, CAR_MODEL).then((running) => {
                this.running = running;
                this.elapsed = 0;
                this.updating = false;
            });
        }

        return 0;
    }

    renderObstacles(
        viewProjectionMatrix: Mat4,
        deltaTime: number
    ): void {
        for (const object of obstacles) {
                this.prepareObject(object, viewProjectionMatrix);
        }

    }

    renderAgents(
        viewProjectionMatrix: Mat4,
        deltaTime: number
    ): void {
        for (const object of agents) {
                this.prepareCar(object, viewProjectionMatrix);
        }

    }

    renderCityMap(viewProjectionMatrix: Mat4): void {
        for (const tile of cityTiles) {
            this.prepareObject(tile, viewProjectionMatrix);
        }
    }

    // Setup UI controls to transform the object
    setupUI() {
        const gui = new GUI();

        const animFolder = gui.addFolder('Animation:')

        animFolder.add( this.settings, 'updateDelay', 0, 2000)

        const lightFolder = gui.addFolder('Traffic lights:')
        lightFolder.add( this.settings, 'trafficLightIntensity', 0, 20)
    }
}

/*
 * Main function to initialize the WebGL context, create the scene, and set up the UI.
 */
async function main(): Promise<number> {
    const canvas = document.querySelector('canvas');
    if (!canvas) {
        throw new Error('No canvas element found in the document');
    }

    const gl = canvas.getContext('webgl2');
    if (!gl) {
        throw new Error('WebGL2 is not supported by this browser');
    }

    const scene = new APIConnectionScene(gl);

    // Initialize the agents model
    await initAgentsModel();

    // Get the agents and obstacles
    await getCityMap(scene, 'cube');
    await getAgents(scene, CAR_MODEL);

    scene.setupUI();
    scene.draw(0);

    return 0;
}

main()
