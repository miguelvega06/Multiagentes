# Multiagentes
Modelación de sistemas multiagentes con gráficas computacionales (Gpo 322)

# Integrantes
- Pablo Paz
- Miguel Eduardo Vega

# Descripción
El reto consiste en proponer una solución al problema de movilidad urbana en México, mediante un enfoque que reduzca la congestión vehicular al simular de manera gráfica el tráfico, representando la salida de un sistema multi agentes.

Imagina una solución que implemente una de las siguientes estrategias de ejemplo:

Controlar y asignar los espacios de estacionamiento disponible en una zona de la ciudad, evitando así que los autos estén dando vueltas para encontrar estacionamiento.
Compartir tu vehículo con otras personas. Aumentando la ocupación de los vehículos, reduciría el número de vehículos en las calles.
Tomar las rutas menos congestionadas. Quizás no más las cortas, pero las rutas con menos tráfico. Más movilidad, menos consumo, menos contaminación.
Que permita a los semáforos coordinar sus tiempos y, así, reducir la congestión de un cruce. O, quizás, indicar en qué momento un vehículo va a cruzar una intersección y que de esta forma, el semáforo puede determinar el momento y duración de la luz verde.

Nuestra solución resumida: Implementamos tomar las rutas menos congestionadas: cada coche planea su ruta con A* sumando costo al tráfico y a los semáforos en rojo, y la recalcula cada 3 pasos.

En este repo copiamos las dos carpetas principales de lo usado en clase para basarnos en ellas. Dentro de la carpeta de docs se encuentra el reporte, el link a la simulación y la justificación de IA.

Para correr la simulación se usa docker: docker compose up --build

## Créditos

### Modelos 3D
- **Edificios:** ["New York Buildings"](https://sketchfab.com/3d-models/new-york-buildings-e7922fe0f7b14ed786f84529f9217dac)
  de [sumitmangela](https://sketchfab.com/sumitmangela), con licencia
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Adaptado: se dividieron las caras de más de 3 vértices en triángulos para cargarlo en WebGL
  y se usaron 19 de sus modelos.
- **Coche y llantas:** modelos `car-2024-301` y `wheel` del repositorio del curso TC2008B.
- **Semáforo:** ["LowPoly Traffic Light - Low Poly Free !"](https://sketchfab.com/3d-models/lowpoly-traffic-light-low-poly-free-0098d2e06af641a2b74b42dffc11daf3)
  de [Matrixxy](https://sketchfab.com/Matrixxy), con licencia
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

### Código base
- Plantilla del curso TC2008B (Octavio Navarro): servidor Flask, conexión con WebGL y mapas de la ciudad.


Video de la simulación: [Video simulacion](https://youtu.be/SCKKI4KTtWc)
