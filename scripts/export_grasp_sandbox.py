"""Export the chair-lab mesh and distilled grasp ranker for the static website."""

import base64
import json
from pathlib import Path
import re
import sys
import textwrap

import numpy as np
import pinocchio as pin
from pxr import Usd, UsdGeom
from scipy.spatial.transform import Rotation
from torch import nn
import yaml


SITE = Path(__file__).resolve().parents[1]
WORKSPACE = SITE.parent
PROJECT = WORKSPACE / "SuperQ_ALORE"
ASSETS = PROJECT / "source/SuperQ_ALORE/SuperQ_ALORE/assets"
RUN = PROJECT / "logs/rsl_rl/Grasp_Ranking/chair-lab"
JOINT_NAMES = ("arm_sh0", "arm_sh1", "arm_el0", "arm_el1", "arm_wr0", "arm_wr1", "arm_f1x")

sys.path.insert(0, str(WORKSPACE / "Grasp-TAGS-real-world-deployment"))
from grasp_poses_ranking import GraspPose, _object_in_robot_frame, load_return_agent  # noqa: E402


def load_chair():
    text = (ASSETS / "objects/pre_grasping.yaml").read_text()
    objects = yaml.safe_load(text)["objects"] or {}
    if "chair_lab" in objects:
        return objects["chair_lab"]
    # The simulator catalog keeps inactive entries commented out.
    block = re.search(r"^  # chair_lab:\n(?:^  # {2,}[^\n]*\n?)+", text, re.MULTILINE)
    if block is None:
        raise ValueError("The chair_lab entry is absent from pre_grasping.yaml.")
    return yaml.safe_load(re.sub(r"^  # ", "", block[0], flags=re.MULTILINE))["chair_lab"]


def mesh_buffer(path):
    stage = Usd.Stage.Open(str(path))
    cache = UsdGeom.XformCache()
    meshes = []
    for prim in stage.Traverse():
        if not prim.IsA(UsdGeom.Mesh):
            continue
        mesh = UsdGeom.Mesh(prim)
        if mesh.ComputeVisibility() == "invisible" or mesh.ComputePurpose() not in ("default", "render"):
            continue
        corners = np.asarray(mesh.GetFaceVertexIndicesAttr().Get())
        if set(mesh.GetFaceVertexCountsAttr().Get()) != {3} or mesh.GetNormalsInterpolation() != "faceVarying":
            raise ValueError(f"Expected triangles with per-corner normals at {prim.GetPath()}.")
        transform = np.asarray(cache.GetLocalToWorldTransform(prim))
        positions = np.asarray(mesh.GetPointsAttr().Get())[corners] @ transform[:3, :3] + transform[3, :3]
        normals = np.asarray(mesh.GetNormalsAttr().Get()) @ np.linalg.inv(transform[:3, :3]).T
        normals /= np.linalg.norm(normals, axis=1, keepdims=True)
        meshes.append(np.column_stack((positions, normals)))
    return np.concatenate(meshes).astype("<f4")


def grasp_metadata(poses):
    model = pin.buildModelFromUrdf(str(ASSETS / "spot/spot_with_arm.urdf"))
    data = model.createData()
    jaw_frame = model.getFrameId("arm_link_jaw")
    labels = {"back": "Backrest", "handle_right": "Right armrest", "handle_left": "Left armrest"}
    grasps = []
    for pose_id, entry in poses.items():
        pose = GraspPose(pose_id, tuple(entry["robot_position"]), tuple(entry["robot_orientation"]),
                         tuple(entry["joint_configuration"]))
        config = pin.neutral(model)
        for name, value in zip(JOINT_NAMES, pose.joints, strict=True):
            config[model.joints[model.getJointId(name)].idx_q] = value
        pin.framesForwardKinematics(model, data, config)
        jaw = data.oMf[jaw_frame]
        base = Rotation.from_quat(np.roll(pose.orientation, -1)).as_matrix()
        orientation = base @ jaw.rotation
        position = np.asarray(pose.position) + base @ jaw.translation + 0.20 * orientation[:, 0]
        grasps.append({
            "id": pose_id,
            "label": labels[pose_id],
            "features": _object_in_robot_frame(pose).flatten().tolist() + list(pose.joints[:-1]),
            "position": position.tolist(),
            "forward": orientation[:, 0].tolist(),
            "opening": orientation[:, 2].tolist(),
        })
    return grasps


def main():
    chair = load_chair()
    geometry = mesh_buffer(PROJECT / chair["asset_path"])
    model = load_return_agent(RUN / "model_7999.pt")
    layers = [layer for layer in model if isinstance(layer, nn.Linear)]
    training = yaml.load((RUN / "params/env.yaml").read_text(), Loader=yaml.BaseLoader)
    ranges = training["commands"]["goal_pose"]["ranges"]
    manifest = {
        "vertexCount": len(geometry),
        "bounds": [geometry[:, :3].min(axis=0).tolist(), geometry[:, :3].max(axis=0).tolist()],
        "limits": [list(map(float, ranges[key])) for key in ("pos_x", "pos_y", "yaw")],
        "grasps": grasp_metadata(chair["poses"]),
        "layers": [[layer.in_features, layer.out_features] for layer in layers],
    }
    out = SITE / "static/sandbox"
    out.mkdir(parents=True, exist_ok=True)
    # Little-endian float32: XYZ and normals, then each linear layer's weights and biases.
    packed = bytearray(geometry.tobytes())
    for layer in layers:
        packed.extend(layer.weight.detach().numpy().astype("<f4").tobytes())
        packed.extend(layer.bias.detach().numpy().astype("<f4").tobytes())
    # A classic script also loads when the page is opened directly from disk.
    encoded = textwrap.fill(base64.b64encode(packed).decode("ascii"), width=120)
    (out / "chair-lab.js").write_text(
        "// Generated by scripts/export_grasp_sandbox.py\n"
        f"window.graspSandboxChair = {{\n  model: {json.dumps(manifest, indent=2)},\n"
        f"  packed: `\n{encoded}\n`,\n}};\n",
        encoding="ascii",
    )


if __name__ == "__main__":
    main()
