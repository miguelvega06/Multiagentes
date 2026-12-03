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
import { randomColor, type Color } from '../libs/color.ts';
import { Object3DProgram } from '../libs/object3d_multi_shader.ts';
import { Camera3D } from '../libs/camera3d.ts';
import { Light3D } from '../libs/light3d.ts';
import { cubeFaceColors } from '../libs/shapes.ts';

// Functions and arrays for the communication with the API
import { agents, obstacles, cityTiles, initAgentsModel,
         update, getAgents, getCityMap, registerModelBounds, modelBounds,
         TRAFFIC_LIGHT_MODEL, CAR_MODEL, BULB_MODEL, buildingModel,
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
import vsSkyGLSL from '../assets/shaders/vs_sky.glsl?raw';
import fsSkyGLSL from '../assets/shaders/fs_sky.glsl?raw';

// Day / night colors (r, g, b). The cycle mixes between them.
const SKY_TOP_DAY = [0.25, 0.5, 0.9];
const SKY_TOP_NIGHT = [0.01, 0.02, 0.06];
const SKY_HORIZON_DAY = [0.7, 0.82, 0.95];
const SKY_HORIZON_NIGHT = [0.04, 0.05, 0.11];
const SKY_HORIZON_SUNSET = [0.95, 0.5, 0.25];
const AMBIENT_DAY = [0.35, 0.35, 0.35];
const AMBIENT_NIGHT = [0.08, 0.09, 0.16];
const SUN_DAY = [0.8, 0.8, 0.8];
const SUN_SUNSET = [0.9, 0.55, 0.35];
// Center of the city (x, z), the sun turns around it
const CITY_CENTER = [15, 15];

// Mix two colors: f = 0 gives a, f = 1 gives b
const mix = (a: number[], b: number[], f: number) => a.map((v, i) => v + (b[i] - v) * f);
// 0 below edge0, 1 above edge1, smooth in between (like GLSL smoothstep)
const smoothstep = (edge0: number, edge1: number, x: number) => {
    const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
    return t * t * (3 - 2 * t);
};

// 3D models for the city
import nyObj from '../assets/models/building/new_york/New_York_Buildings.obj?raw';
import nyMtl from '../assets/models/building/new_york/New_York_Buildings.mtl?raw';
import nyEmpireUrl from '../assets/models/building/new_york/empire_texture.png';
import nyChryslerUrl from '../assets/models/building/new_york/chrysler_texture.png';
import nyFlatironUrl from '../assets/models/building/new_york/faltiron.png';
import nyWoolworthUrl from '../assets/models/building/new_york/wool_worth_2.png';
import nyMetlifeUrl from '../assets/models/building/new_york/metlife.png';
import nyTimesUrl from '../assets/models/building/new_york/new_york_times.png';
import nyTowerOneUrl from '../assets/models/building/new_york/tower-one.png';
import nyGlassUrl from '../assets/models/building/new_york/glass.png';
import nyTriangleUrl from '../assets/models/building/new_york/triangle.png';
import nyCommonBuildingsUrl from '../assets/models/building/new_york/common_buildings.png';
import nyCommonUrl from '../assets/models/building/new_york/common.png';
import ny1Url from '../assets/models/building/new_york/1.png';
import ny3Url from '../assets/models/building/new_york/3.png';
import ny4Url from '../assets/models/building/new_york/4.png';
import ny5Url from '../assets/models/building/new_york/5.png';

// Texture of each building inside New_York_Buildings.obj (from its MTL file)
const NY_TEXTURES: Record<string, string> = {
    'emp_state._final': nyEmpireUrl,
    'christler': nyChryslerUrl,
    'flatiron': nyFlatironUrl,
    'woolworth': nyWoolworthUrl,
    'metlife': nyMetlifeUrl,
    'new_york_times': nyTimesUrl,
    'tower_one': nyTowerOneUrl,
    'g1': nyGlassUrl,
    'g2': nyTriangleUrl,
    'g3': nyMetlifeUrl,
    'g4': nyCommonBuildingsUrl,
    'g5': nyTowerOneUrl,
    'g6': nyGlassUrl,
    'b1': nyCommonUrl,
    'b2': nyFlatironUrl,
    'b3': ny4Url,
    'b4': ny1Url,
    'b5': ny5Url,
    'b6': ny3Url,
};
import trafficLightObj from '../assets/models/traffic_light/traffic_light.obj?raw';
import trafficLightMtl from '../assets/models/traffic_light/traffic_light.mtl?raw';
import carObj from '../assets/models/car/car.obj?raw';
import carMtl from '../assets/models/car/car.mtl?raw';
import wheelObj from '../assets/models/car/wheel.obj?raw';

// Length of a car in world units (one map cell = 1)
const CAR_LENGTH = 0.8;
// Wheels, in the car model's own units (the car is 9.4 long, front at +X).
// The body is raised WHEEL_LIFT so the bottom of the wheels shows
const WHEEL_MODEL = 'wheel';
const WHEEL_RADIUS = 0.9;
const WHEEL_WIDTH = 0.55;
const WHEEL_LIFT = 0.45;
// (x, z) of each wheel center: front axle x = 3.2, rear x = -2.5
const WHEEL_POSITIONS = [[3.2, 1.95], [3.2, -1.95], [-2.5, 1.95], [-2.5, -1.95]];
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
        // Day / night cycle: seconds a whole day lasts, and the current
        // time (0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset)
        dayLength: 60,
        timeOfDay: 0.35,
        pauseDay: false,
    };

    // Sky cube and the colors computed by updateDayCycle() for this frame
    sky!: Object3DProgram;
    // Wheel model, drawn under every car in prepareCar()
    wheel!: Object3DProgram;
    sky_uniforms: Record<string, unknown> = {};
    night: number = 0;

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
            sky: {vs: vsSkyGLSL, fs: fsSkyGLSL},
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
        // Sky: the same cube, drawn huge around the camera with the sky shader
        this.sky = this.addObject('sky', 'sky', cubeFaceColors(1), [1, 1, 1, 1]);

        // Building model: uses a single texture for the whole model
        for (const [name, textureUrl] of Object.entries(NY_TEXTURES)) {
            this.addTexturedModel(buildingModel(name), nyObj, textureUrl, nyMtl, name);
        }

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

        // Wheel model: one dark color, drawn 4 times under each car
        const wheelArrays: ObjArrays = new ObjLoader().loadObj(wheelObj);
        registerModelBounds(WHEEL_MODEL, wheelArrays.a_position.data);
        this.wheel = this.addObject(WHEEL_MODEL, 'phong', wheelArrays, [0.08, 0.08, 0.08, 1]);
        this.wheel.shininess = 10;
    }

    // Textures already created, by URL, so two models with the same image
    // share it instead of loading it twice
    textures = new Map<string, WebGLTexture>();

    /*
     * Load an OBJ model drawn with a single texture image, to be
     * duplicated later with scene.duplicateObject(..., name).
     * mtl: the model's MTL file; parts without a texture use its colors.
     * objectName: load only this object ('o' line) of the OBJ file.
     */
    addTexturedModel(name: string, obj: string, textureUrl: string,
                     mtl?: string, objectName?: string): void {
        const { gl } = this;
        const loader = new ObjLoader();
        if (mtl) loader.loadMtl(mtl);
        const arrays: ObjArrays = loader.loadObj(obj, objectName);
        registerModelBounds(name, arrays.a_position.data);
        const model = this.addObject(name, 'phongTex', arrays, [1, 1, 1, 1]);
        model.shininess = 20;
        if (!this.textures.has(textureUrl)) {
            this.textures.set(textureUrl, twgl.createTexture(gl, {
                min: gl.LINEAR_MIPMAP_LINEAR,
                mag: gl.LINEAR,
                flipY: true,
                src: textureUrl,
            }));
        }
        model.texture = this.textures.get(textureUrl)!;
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
        //    (raised by WHEEL_LIFT so the wheels show under it)
        // 2. Scale it to the right size   3. Rotate it   4. Move it to the cell
        const cx = (bounds.min[0] + bounds.max[0]) / 2;
        const cz = (bounds.min[2] + bounds.max[2]) / 2;
        const centerMat = M4.translation(V3.create(-cx, -bounds.min[1] + WHEEL_LIFT, -cz));
        const scaMat = M4.scale(V3.create(scale, scale, scale));
        const rotMat = M4.rotationY(angle);
        const traMat = M4.translation(V3.create(x, 0.03, z));

        // Placement shared by the body and its wheels
        const carMat = M4.multiply(traMat, M4.multiply(rotMat, scaMat));
        this.drawWithTransforms(object, M4.multiply(carMat, centerMat), viewProjectionMatrix);

        // Wheels: the wheel model has its axle along X and radius 1, so it is
        // turned to point its axle across the car (Z) and scaled to size
        const wheelBounds = modelBounds[WHEEL_MODEL];
        const wheelThickness = wheelBounds.max[0] - wheelBounds.min[0];
        const wheelRadius = (wheelBounds.max[1] - wheelBounds.min[1]) / 2;
        const wheelShape = M4.multiply(
            M4.rotationY(Math.PI / 2),
            M4.scale(V3.create(WHEEL_WIDTH / wheelThickness,
                               WHEEL_RADIUS / wheelRadius,
                               WHEEL_RADIUS / wheelRadius)),
        );
        for (const [wx, wz] of WHEEL_POSITIONS) {
            const place = M4.translation(V3.create(wx - cx, WHEEL_RADIUS, wz - cz));
            const wheelMat = M4.multiply(carMat, M4.multiply(place, wheelShape));
            this.drawWithTransforms(this.wheel, wheelMat, viewProjectionMatrix);
        }
    }

    /*
     * Day / night cycle: advance the clock, move the sun around the city
     * and mix the day and night colors of the light and the sky.
     */
    updateDayCycle(deltaTime: number): void {
        const s = this.settings;
        if (!s.pauseDay) {
            s.timeOfDay = (s.timeOfDay + deltaTime / 1000 / s.dayLength) % 1;
        }

        // The sun rises at 0.25 and sets at 0.75. height > 0 during the day
        const angle = (s.timeOfDay - 0.25) * 2 * Math.PI;
        const height = Math.sin(angle);
        const day = smoothstep(-0.15, 0.25, height);
        // Close to the horizon (sunrise / sunset): orange tones
        const sunset = 1 - smoothstep(0, 0.35, Math.abs(height));
        this.night = 1 - day;

        const sunDirection = [Math.cos(angle), height, 0.25];
        const length = Math.hypot(...sunDirection);
        this.light.position = {
            x: CITY_CENTER[0] + 40 * sunDirection[0],
            y: 40 * sunDirection[1],
            z: CITY_CENTER[1] + 40 * sunDirection[2],
        };

        const sun = mix(SUN_DAY, SUN_SUNSET, sunset).map(v => v * day);
        this.light.ambient = [...mix(AMBIENT_NIGHT, AMBIENT_DAY, day), 1] as Color;
        this.light.diffuse = [...sun, 1] as Color;
        this.light.specular = [...sun.map(v => v * 0.3), 1] as Color;

        this.sky_uniforms = {
            u_skyTop: mix(SKY_TOP_NIGHT, SKY_TOP_DAY, day),
            u_skyHorizon: mix(mix(SKY_HORIZON_NIGHT, SKY_HORIZON_DAY, day),
                              SKY_HORIZON_SUNSET, sunset * 0.8),
            u_sunDirection: sunDirection.map(v => v / length),
            u_night: this.night,
        };
    }

    /*
     * Draw the sky cube around the camera, behind everything else.
     */
    renderSky(viewProjectionMatrix: Mat4): void {
        const { gl } = this;
        // A cube of half size 100 (the camera sees up to 200), on the camera
        const transforms = M4.multiply(
            M4.translation(this.camera.posArray),
            M4.scale(V3.create(100, 100, 100)),
        );
        // The camera is inside the cube: draw its inner faces, and don't
        // write depth so the city is always drawn in front of it
        gl.disable(gl.CULL_FACE);
        gl.depthMask(false);
        this.drawInstance(this.sky, {
            ...this.sky_uniforms,
            u_worldViewProjection: M4.multiply(viewProjectionMatrix, transforms),
        });
        gl.depthMask(true);
        gl.enable(gl.CULL_FACE);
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

        // Move the sun and update the light and sky colors
        this.updateDayCycle(deltaTime);

        // Clear the canvas
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        // Tell webgl to cull faces
        gl.enable(gl.CULL_FACE);
        gl.enable(gl.DEPTH_TEST);

        // Red / green point lights of the traffic lights
        // (up to 3 times brighter at night, when they stand out the most)
        const pointLights = getTrafficPointLights(
            this.settings.trafficLightIntensity * (1 + 2 * this.night));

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

        this.renderSky(viewProjectionMatrix);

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

        const dayFolder = gui.addFolder('Día y noche:')
        dayFolder.add( this.settings, 'dayLength', 10, 300).name('Duración del día (s)')
        dayFolder.add( this.settings, 'timeOfDay', 0, 1).name('Hora (0.5 = mediodía)').listen()
        dayFolder.add( this.settings, 'pauseDay').name('Pausar')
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
