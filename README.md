# Grasp-TAGS

Project webpage for **Grasp-TAGS: Task-Aware Grasp Selection via Critic Distillation for Prehensile Loco-Manipulation**.

## Grasp selection sandbox

Open `index.html` and select **Try the sandbox**. The sandbox also works when served with `python3 -m http.server 8000` at `http://localhost:8000/#grasp-sandbox`.
The sandbox runs the distilled chair-lab return network in the browser. Its colors represent the relative ranking of the three grasps for the current goal.

To refresh the browser assets after updating the model or catalog, run `python scripts/export_grasp_sandbox.py` in a Python environment with OpenUSD, Pinocchio, NumPy, SciPy, PyTorch, and PyYAML. The exporter uses the sibling `SuperQ_ALORE` and `Grasp-TAGS-real-world-deployment` repositories and writes the chair geometry and distilled ranker to `static/sandbox/chair-lab.js`.

## Website license

The website template is adapted from [NeRFies](https://github.com/nerfies/nerfies.github.io) and [PerAct](https://github.com/peract/peract.github.io).

<a rel="license" href="http://creativecommons.org/licenses/by-sa/4.0/"><img alt="Creative Commons License" style="border-width:0" src="https://i.creativecommons.org/l/by-sa/4.0/88x31.png" /></a><br>This work is licensed under a <a rel="license" href="http://creativecommons.org/licenses/by-sa/4.0/">Creative Commons Attribution-ShareAlike 4.0 International License</a>.
