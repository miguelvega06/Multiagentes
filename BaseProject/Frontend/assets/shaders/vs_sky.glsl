#version 300 es
// Sky: a big cube centered on the camera. Each vertex position is also
// the direction from the camera, used by fs_sky.glsl to color the sky.
in vec4 a_position;

uniform mat4 u_worldViewProjection;

out vec3 v_direction;

void main() {
    v_direction = a_position.xyz;
    gl_Position = u_worldViewProjection * a_position;
}
