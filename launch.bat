@echo off
title SwarmHarvest Simulation Launcher
cd /d "%~dp0"
echo ========================================================
echo       Starting SwarmHarvest Multi-Agent Simulation
echo ========================================================
python run_simulation.py
pause
