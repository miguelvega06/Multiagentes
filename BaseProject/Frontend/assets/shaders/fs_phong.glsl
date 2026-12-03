#version 300 es
precision highp float;

in vec3 v_normal;
in vec3 v_surfaceToLight;
in vec3 v_surfaceToView;
in vec3 v_worldPosition;

// Scene uniforms
uniform vec4 u_ambientLight;
uniform vec4 u_diffuseLight;
uniform vec4 u_specularLight;

// Material uniforms
uniform vec4 u_ambientColor;
uniform vec4 u_diffuseColor;
uniform vec4 u_specularColor;
uniform float u_shininess;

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

    vec4 ambient = u_ambientColor * u_ambientLight;
    vec4 diffuse = diffuseIntensity * u_diffuseColor * u_diffuseLight;
    vec4 specular = specularIntensity * u_specularColor * u_specularLight;
    outColor = ambient + diffuse + specular
             + vec4(pointLights(normal, u_diffuseColor.rgb), 0.0);
}
