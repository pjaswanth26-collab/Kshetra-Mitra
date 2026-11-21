import subprocess, sys, os

sim_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "simulation")
main_script = os.path.join(sim_dir, "main.py")
subprocess.run([sys.executable, main_script])
