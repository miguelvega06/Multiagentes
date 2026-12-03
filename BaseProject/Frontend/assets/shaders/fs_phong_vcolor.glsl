#version 300 es
precision highp float;

in vec3 v_normal;
in vec3 v_surfaceToLight;
in vec3 v_surfaceToView;
in vec3 v_worldPosition;
in vec4 v_color;

// Scene uniforms
uniform vec4 u_ambientLight;
uniform vec4 u_diffuseLight;
uniform vec4 u_specularLight;

// Material uniforms
uniform vec4 u_specularColor;
uniform float u_shininess;
// Traffic lights: -1 = not a light, 0 = red, 1 = green
uniform int u_lightState;

// Traffic light point lights (red / green), with distance attenuation
#define MAX_POINT_LIGHTS 64
uniform int u_numPointLights;
uniform vec3 u_pointLightPosition[MAX_POINT_LIGHTS];
uniform vec4 u_pointLightColor[MAX_POINT_LIGHTS];

vec3 pointLights(vec3 normal, vec3 baseColor) {
    vec3 total = vec3(0.0);
    for (int i = 0; i < MAX_POINT_LIGHTS; i++) {
        if (i >= u_numPointLights) break;
        vec3 toLight = u_pointLightPosition[i] - v_worldPosition;
        float distance = length(toLight);
        float attenuation = 1.0 / (1.0 + 1.5 * distance + 3.0 * distance * distance);
        float diffuse = max(dot(normal, toLight / distance), 0.0);
        total += u_pointLightColor[i].rgb * diffuse * attenuation;
    }
    return total * baseColor;
}

out vec4 outColor;

void main() {
    vec3 normal = normalize(v_normal);
    vec3 lightDirection = normalize(v_surfaceToLight);
    vec3 viewDirection = normalize(v_surfaceToView);

    float diffuseIntensity = max(dot(normal, lightDirection), 0.0);
    vec3 reflectionDirection = reflect(-lightDirection, normal);
    float specularIntensity = 0.0;
    if (diffuseIntensity > 0.0) {
        specularIntensity = pow(
            max(dot(viewDirection, reflectionDirection), 0.0),
            u_shininess
        );
    }

    // The per-vertex color (from the MTL Kd) is the material color
    vec4 color = v_color;
    vec3 glow = vec3(0.0);

    // Traffic light lamps: identify them by their material color,
    // turn off the ones that don't match the state and make the other glow
    if (u_lightState >= 0) {
        bool isRed    = v_color.r > 0.6 && v_color.g < 0.2 && v_color.b < 0.2;
        bool isGreen  = v_color.g > 0.6 && v_color.r < 0.2 && v_color.b < 0.2;
        bool isYellow = v_color.r > 0.6 && v_color.g > 0.6 && v_color.b < 0.2;
        bool isOn = (isRed && u_lightState == 0) || (isGreen && u_lightState == 1);
        if (isOn) {
            glow = v_color.rgb * 0.9;
        } else if (isRed || isGreen || isYellow) {
            color.rgb *= 0.12;
        }
    }

    vec4 ambient = color * u_ambientLight;
    vec4 diffuse = diffuseIntensity * color * u_diffuseLight;
    vec4 specular = specularIntensity * u_specularColor * u_specularLight;
    outColor = vec4((ambient + diffuse + specular).rgb + glow
                    + pointLights(normal, color.rgb), color.a);
}
