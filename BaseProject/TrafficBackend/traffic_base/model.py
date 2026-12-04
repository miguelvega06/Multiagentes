from mesa import Model
from mesa.discrete_space import OrthogonalMooreGrid
from .agent import *
from .city_graph import CityGraph
import json


class CityModel(Model):
    """
    Creates a model based on a city map.

    Args:
        N: Number of agents in the simulation
        seed: Random seed for the model
    """

    def __init__(self, N, seed=42):

        super().__init__(seed=seed)

        # Load the map dictionary. The dictionary maps the characters in the map file to the corresponding agent.
        dataDictionary = json.load(open("city_files/mapDictionary.json"))

        self.num_agents = N
        self.traffic_lights = []

        # New cars are added at the spawn points every this many steps
        self.spawn_interval = 10
        self.cars_spawned = 0
        self.cars_arrived = 0
        # The simulation stops only after this many spawn attempts in a row
        # add no car (one blocked attempt is just a momentary jam)
        self.max_failed_spawns = 10
        self.failed_spawns = 0

        # Load the map file. The map file is a text file where each character represents an agent.
        with open("city_files/2026_base.txt") as baseFile:
            lines = baseFile.readlines()
            self.width = len(lines[0].strip())
            self.height = len(lines)

            self.grid = OrthogonalMooreGrid(
                [self.width, self.height], capacity=100, torus=False
            )

            # Goes through each character in the map file and creates the corresponding agent.
            for r, row in enumerate(lines):
                for c, col in enumerate(row.strip()):

                    cell = self.grid[(c, self.height - r - 1)]

                    if col in ["v", "^", ">", "<"]:
                        agent = Road(self, cell, dataDictionary[col])

                    elif col in ["S", "s"]:
                        agent = Traffic_Light(
                            self,
                            cell,
                            False if col == "S" else True,
                            int(dataDictionary[col]),
                        )
                        self.traffic_lights.append(agent)

                    elif col == "#":
                        agent = Obstacle(self, cell)

                    elif col == "D":
                        agent = Destination(self, cell)

            # Street graph used by the cars to plan their routes
            self.city = CityGraph([line.strip() for line in lines], dataDictionary)

        # Spawn points: the drivable corners of the map, and the destinations
        # that can be reached from each one
        self.spawn_points = self.city.corners()
        self.spawn_destinations = {
            p: self.city.reachable_destinations(p) for p in self.spawn_points
        }

        self.running = True
        self.spawn_cars()

    def spawn_cars(self):
        """
        Add one car on every free spawn point, with a random destination.
        Returns how many cars were added.
        """
        added = 0
        for position in self.spawn_points:
            cell = self.grid[position]
            if any(isinstance(a, Car) for a in cell.agents):
                continue
            destinations = self.spawn_destinations[position]
            if not destinations:
                continue
            Car(self, cell, self.random.choice(destinations))
            added += 1
        self.cars_spawned += added
        return added

    def step(self):
        """Advance the model by one step."""
        self.agents.shuffle_do("step")

        # Every few steps add new cars. If none fits several times in a row,
        # the city is full: stop.
        if self.steps % self.spawn_interval == 0:
            if self.spawn_cars() > 0:
                self.failed_spawns = 0
            else:
                self.failed_spawns += 1
                if self.failed_spawns >= self.max_failed_spawns:
                    self.running = False
