"""
Builds a directed graph of the city streets from the map file.

Each node is a cell (x, y) in Mesa coordinates (y = 0 is the bottom row).
An edge u -> v means a car standing on u is allowed to move to v
in a single step, following the direction of the streets.

This module does not depend on Mesa, so it can be tested on its own.
"""

import heapq
import networkx as nx

# Movement vector for each direction name used in mapDictionary.json
DIRECTIONS = {
    "Right": (1, 0),
    "Left": (-1, 0),
    "Up": (0, 1),
    "Down": (0, -1),
}

ROAD_SYMBOLS = {"v", "^", ">", "<"}
LIGHT_SYMBOLS = {"S", "s"}
DESTINATION_SYMBOL = "D"


class CityGraph:
    def __init__(self, rows, dictionary):
        """
        rows: list of strings (the map file lines, already stripped)
        dictionary: contents of mapDictionary.json
        """
        self.height = len(rows)
        self.width = len(rows[0])

        # Map symbol for every cell, in Mesa coordinates
        self.symbols = {}
        for r, row in enumerate(rows):
            for c, symbol in enumerate(row):
                self.symbols[(c, self.height - r - 1)] = symbol

        self.destinations = [p for p, s in self.symbols.items() if s == DESTINATION_SYMBOL]
        self.traffic_lights = [p for p, s in self.symbols.items() if s in LIGHT_SYMBOLS]

        # Direction (dx, dy) of every cell a car can drive on
        self.directions = {
            p: DIRECTIONS[dictionary[s]]
            for p, s in self.symbols.items()
            if s in ROAD_SYMBOLS
        }
        self._infer_light_directions()

        self.graph = nx.DiGraph()
        self._build_edges()

    def is_drivable(self, pos):
        return pos in self.directions

    def _infer_light_directions(self):
        """
        Traffic light cells (S / s) don't say which way the street goes.
        Take it from the neighbor roads that are aligned with the street:
        e.g. a light with '<' on its left or right is on a Left street.
        Repeated a few times so lights next to lights (SS) also get one.
        """
        pending = list(self.traffic_lights)
        for _ in range(4):
            still_pending = []
            for (x, y) in pending:
                votes = {}
                # Look at the next cell first; if that says nothing (e.g. the
                # light sits right after a crossing street) look one further
                for distance in (1, 2):
                    for (dx, dy) in DIRECTIONS.values():
                        neighbor = (x + dx * distance, y + dy * distance)
                        direction = self.directions.get(neighbor)
                        # Only roads in line with this neighbor count
                        if direction is not None and abs(direction[0]) == abs(dx) and abs(direction[1]) == abs(dy):
                            votes[direction] = votes.get(direction, 0) + 1
                    if votes:
                        break
                if votes:
                    self.directions[(x, y)] = max(votes, key=votes.get)
                else:
                    still_pending.append((x, y))
            pending = still_pending
            if not pending:
                break

    def _build_edges(self):
        for (x, y), (dx, dy) in self.directions.items():
            here = (x, y)
            is_light = self.symbols[here] in LIGHT_SYMBOLS

            # 1. Move forward, unless the next cell goes the opposite way
            forward = (x + dx, y + dy)
            if self.is_drivable(forward) and self.directions[forward] != (-dx, -dy):
                self.graph.add_edge(here, forward)

            # 2. Turn into a side street that leaves in that direction
            for (px, py) in ((-dy, dx), (dy, -dx)):
                side = (x + px, y + py)
                if self.directions.get(side) == (px, py):
                    self.graph.add_edge(here, side)

            # 3. Lane change: forward-diagonal into a parallel lane with the
            #    same direction. Not allowed into or out of a traffic light,
            #    so cars can't sneak past a red light.
            for (px, py) in ((-dy, dx), (dy, -dx)):
                side = (x + px, y + py)
                diagonal = (x + dx + px, y + dy + py)
                if (
                    not is_light
                    and self.directions.get(side) == (dx, dy)
                    and self.directions.get(diagonal) == (dx, dy)
                    and self.symbols[diagonal] not in LIGHT_SYMBOLS
                ):
                    self.graph.add_edge(here, diagonal)

            # 4. Enter a destination that is right next to this cell
            for (ox, oy) in DIRECTIONS.values():
                neighbor = (x + ox, y + oy)
                if self.symbols.get(neighbor) == DESTINATION_SYMBOL:
                    self.graph.add_edge(here, neighbor)

    def corners(self):
        """The four corners of the map that are drivable (spawn points)."""
        candidates = [
            (0, 0),
            (self.width - 1, 0),
            (0, self.height - 1),
            (self.width - 1, self.height - 1),
        ]
        return [p for p in candidates if self.is_drivable(p)]

    def reachable_destinations(self, start):
        """Destinations that can be reached from a start cell."""
        reachable = nx.descendants(self.graph, start)
        return [d for d in self.destinations if d in reachable]

    @staticmethod
    def is_lane_change(u, v):
        """A lane change is the only move that changes x and y at once."""
        return u[0] != v[0] and u[1] != v[1]

    def route(self, start, goal, blocked_cost=None, lane_change_cost=0):
        """
        A* from start to goal. Returns the list of cells to follow
        (without start), or None if there is no route.
        blocked_cost: optional function cell -> extra cost (traffic).
        lane_change_cost: extra cost for each lane change, so the car
            only changes lanes when it really saves time (no zigzag).
        Based on the A* of Act 5.5: priority queue ordered by f = g + h.
        """
        def heuristic(cell):
            # Manhattan distance, as in Act 5.5. A lane change (diagonal)
            # costs 1 + lane_change_cost, so it never costs less than the
            # 2 that Manhattan counts for it
            return abs(cell[0] - goal[0]) + abs(cell[1] - goal[1])

        open_list = [(heuristic(start), 0, start)]   # (f, g, cell)
        best_g = {start: 0}
        parent = {start: None}

        while open_list:
            _f, g, current = heapq.heappop(open_list)
            if g > best_g[current]:       # an old, worse entry: ignore it
                continue
            if current == goal:           # rebuild the path backwards
                path = []
                while current != start:
                    path.append(current)
                    current = parent[current]
                return path[::-1]
            for neighbor in self.graph.successors(current):
                cost = 1 + (blocked_cost(neighbor) if blocked_cost else 0)
                if self.is_lane_change(current, neighbor):
                    cost += lane_change_cost
                new_g = g + cost
                if new_g < best_g.get(neighbor, float("inf")):
                    best_g[neighbor] = new_g
                    parent[neighbor] = current
                    heapq.heappush(open_list, (new_g + heuristic(neighbor), new_g, neighbor))
        return None
