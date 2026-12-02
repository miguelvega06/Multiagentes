from mesa.discrete_space import CellAgent, FixedAgent

class Car(CellAgent):
    """
    Car that drives to a destination following the streets.
    It plans its route with A* and keeps re-planning while it drives,
    using the current traffic, so it can go around traffic jams.
    """
    # Steps (= seconds at 1 step per second) a car accepts being stopped
    # (by a car in front or a red light) before forcing a new route
    PATIENCE = 3
    # Every this many steps the car looks for a better route
    REPLAN_EVERY = 3
    # Only take a new route if it costs less than 80% of the current one
    SWITCH_RATIO = 0.8
    # Extra cost of each lane change. Higher = the car keeps its lane more
    # and only changes when the jam ahead is worth it. A moving car in a cell
    # costs 3 and a stopped one 7, so with 5 a car won't change lanes just
    # because of a moving car in front, but it will to get around a jam.
    LANE_CHANGE_COST = 5

    def __init__(self, model, cell, destination):
        """
        Creates a new car.
        Args:
            model: Model reference for the agent
            cell: The initial position of the agent
            destination: (x, y) of the Destination cell it has to reach
        """
        super().__init__(model)
        self.cell = cell
        self.destination = destination
        # Direction of the last movement (dx, dy), used to orient the 3D model
        self.direction = model.city.directions.get(cell.coordinate, (1, 0))
        self.waiting = 0            # steps stopped in a row
        self.steps_since_plan = 0
        self.route = model.city.route(
            cell.coordinate, destination, lane_change_cost=self.LANE_CHANGE_COST
        ) or []

    def _car_at(self, position):
        for agent in self.model.grid[position].agents:
            if isinstance(agent, Car):
                return agent
        return None

    def _red_light_at(self, position):
        for agent in self.model.grid[position].agents:
            if isinstance(agent, Traffic_Light) and not agent.state:
                return True
        return False

    def _traffic_cost(self, position):
        """Extra cost of a cell right now: cars (worse if stopped) and red lights."""
        cost = 0
        car = self._car_at(position)
        if car is not None:
            cost += 3
            if car.waiting > 0:
                cost += 4
        if self._red_light_at(position):
            cost += 2
        return cost

    def _route_cost(self, route):
        """Same cost A* uses: steps + traffic + lane changes."""
        cost = 0
        previous = self.cell.coordinate
        for cell in route:
            cost += 1 + self._traffic_cost(cell)
            if self.model.city.is_lane_change(previous, cell):
                cost += self.LANE_CHANGE_COST
            previous = cell
        return cost

    def _replan(self):
        """
        Run A* again from the current cell with the current traffic.
        Keep the new route only if it is clearly better, or if the
        car ran out of patience.
        """
        self.steps_since_plan = 0
        new_route = self.model.city.route(
            self.cell.coordinate, self.destination, self._traffic_cost,
            lane_change_cost=self.LANE_CHANGE_COST,
        )
        if not new_route:
            return
        impatient = self.waiting >= self.PATIENCE
        if (
            impatient
            or not self.route
            or self._route_cost(new_route) < self.SWITCH_RATIO * self._route_cost(self.route)
        ):
            self.route = new_route
        if impatient:
            self.waiting = 0

    def step(self):
        """
        Re-plan if needed, then move one cell along the route if it is free
        and not a red light. Remove the car when it reaches its destination.
        """
        self.steps_since_plan += 1
        if (
            not self.route
            or self.waiting >= self.PATIENCE
            or self.steps_since_plan >= self.REPLAN_EVERY
        ):
            self._replan()
        if not self.route:
            return

        next_position = self.route[0]

        # Stopped by a red light or a car in front: both count as traffic
        if self._red_light_at(next_position) or self._car_at(next_position):
            self.waiting += 1
            return

        # Move
        x, y = self.cell.coordinate
        self.direction = (next_position[0] - x, next_position[1] - y)
        self.cell = self.model.grid[next_position]
        self.route.pop(0)
        self.waiting = 0

        # Arrived: take the car out of the simulation
        if next_position == self.destination:
            self.model.cars_arrived += 1
            self.remove()

class Traffic_Light(FixedAgent):
    """
    Traffic light. Where the traffic lights are in the grid.
    """
    def __init__(self, model, cell, state = False, timeToChange = 10):
        """
        Creates a new Traffic light.
        Args:
            model: Model reference for the agent
            cell: The initial position of the agent
            state: Whether the traffic light is green or red
            timeToChange: After how many step should the traffic light change color 
        """
        super().__init__(model)
        self.cell = cell
        self.state = state
        self.timeToChange = timeToChange

    def step(self):
        """ 
        To change the state (green or red) of the traffic light in case you consider the time to change of each traffic light.
        """
        if self.model.steps % self.timeToChange == 0:
            self.state = not self.state

class Destination(FixedAgent):
    """
    Destination agent. Where each car should go.
    """
    def __init__(self, model, cell):
        """
        Creates a new destination agent
        Args:
            model: Model reference for the agent
            cell: The initial position of the agent
        """
        super().__init__(model)
        self.cell = cell

class Obstacle(FixedAgent):
    """
    Obstacle agent. Just to add obstacles to the grid.
    """
    def __init__(self, model, cell):
        """
        Creates a new obstacle.
        
        Args:
            model: Model reference for the agent
            cell: The initial position of the agent
        """
        super().__init__(model)
        self.cell = cell

class Road(FixedAgent):
    """
    Road agent. Determines where the cars can move, and in which direction.
    """
    def __init__(self, model, cell, direction= "Left"):
        """
        Creates a new road.
        Args:
            model: Model reference for the agent
            cell: The initial position of the agent
        """
        super().__init__(model)
        self.cell = cell
        self.direction = direction
