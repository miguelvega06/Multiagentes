#version 300 es
precision highp float;

in vec3 v_normal;
in vec3 v_surfaceToLight;
in vec3 v_surfaceToView;

// Scene uniforms
uniform vec4 u_ambientLight;
uniform vec4 u_diffuseLight;
uniform vec4 u_specularLight;

// Material uniforms
uniform vec4 u_ambientColor;
uniform vec4 u_diffuseColor;
uniform vec4 u_specularColor;
uniform float u_shininess;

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
    outColor = ambient + diffuse + specular;
}
