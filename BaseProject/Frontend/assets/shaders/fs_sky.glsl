#version 300 es
precision highp float;

in vec3 v_direction;

// Set every frame by the day / night cycle (random_agents.ts)
uniform vec3 u_skyTop;        // color straight up
uniform vec3 u_skyHorizon;    // color at the horizon
uniform vec3 u_sunDirection;  // direction towards the sun
uniform float u_night;        // 0 = day, 1 = night (shows the stars)

out vec4 outColor;

void main() {
    vec3 direction = normalize(v_direction);
    float up = clamp(direction.y, 0.0, 1.0);

    // Gradient from the horizon to the top of the sky
    vec3 color = mix(u_skyHorizon, u_skyTop, pow(up, 0.6));
    // Below the horizon: a darker version of the horizon color
    if (direction.y < 0.0) {
        color = u_skyHorizon * 0.6;
    }

    // Sun: a small bright disc
    float sun = smoothstep(0.9985, 0.9995, dot(direction, u_sunDirection));
    color = mix(color, vec3(1.0, 0.95, 0.8), sun);

    // Stars: a few random directions turned on at night
    vec3 cell = floor(direction * 150.0);
    float random = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    color += step(0.997, random) * u_night * up * vec3(0.9);

    outColor = vec4(color, 1.0);
}
