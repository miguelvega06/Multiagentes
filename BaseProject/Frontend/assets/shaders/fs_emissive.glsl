#version 300 es
precision highp float;

// Objects that emit their own light (traffic light bulbs):
// always drawn at full color, not affected by the scene lights
uniform vec4 u_diffuseColor;

out vec4 outColor;

void main() {
    outColor = u_diffuseColor;
}
