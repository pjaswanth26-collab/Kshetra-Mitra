"""
Auction coordinator — Contract-Net Protocol.
Two-pass system:
  Pass 1: local radius — prefer nearby robots (efficient)
  Pass 2: global fallback — ensure all idle robots get a task
"""
from config import *
import math


def dist(ax, ay, bx, by):
    return math.hypot(bx - ax, by - ay)


class AuctionCoordinator:
    def __init__(self):
        self.timer = 0

    def run(self, robots, crops, frame):
        self.timer += 1
        if self.timer < AUCTION_INTERVAL:
            return
        self.timer = 0

        # All ripe, alive, unclaimed crops
        claimed = {id(r.target_crop) for r in robots if r.target_crop is not None}
        tasks   = [c for c in crops
                   if c.alive and c.state == c.RIPE and id(c) not in claimed]

        if not tasks:
            return

        # Eligible robots: idle/moving, have battery, can carry more
        eligible = [r for r in robots
                    if r.state in (r.IDLE, r.MOVING)
                    and r.battery > BATTERY_LOW
                    and r.carrying < CARRY_CAPACITY]

        if not eligible:
            return

        # Sort tasks most-urgent first
        tasks_sorted = sorted(tasks, key=lambda c: -c.urgency)

        assignments    = {}   # id(task) → (robot, task)
        robot_assigned = set()

        # ── Pass 1: within 3× sense radius ───────────────────────────────────
        for task in tasks_sorted:
            best_robot, best_bid = None, float('inf')
            for robot in eligible:
                if robot.rid in robot_assigned:
                    continue
                d   = dist(robot.x, robot.y, task.x, task.y)
                if d > ROBOT_SENSE_RADIUS * 3.5:
                    continue
                bid = robot.bid(task)
                if bid < best_bid:
                    best_bid   = bid
                    best_robot = robot
            if best_robot is not None:
                assignments[id(task)] = (best_robot, task)
                robot_assigned.add(best_robot.rid)

        # ── Pass 2: global fallback for idle unassigned robots ────────────────
        for robot in eligible:
            if robot.rid in robot_assigned:
                continue
            # Find nearest unclaimed task (global — no range limit)
            remaining = [t for t in tasks_sorted if id(t) not in assignments]
            if not remaining:
                break
            nearest = min(remaining,
                          key=lambda t: dist(robot.x, robot.y, t.x, t.y))
            assignments[id(nearest)] = (robot, nearest)
            robot_assigned.add(robot.rid)

        # ── Apply ─────────────────────────────────────────────────────────────
        for _, (robot, task) in assignments.items():
            robot.target_crop = task
            robot.state       = robot.MOVING
