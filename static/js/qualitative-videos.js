(() => {
  "use strict";

  const simulationVideoDirectory = "media/results/synthetic_data/videos";
  const simulationCatalog = {
    "bucket-1": {
      label: "Bucket 1",
      fixedGraspCount: 2,
      poses: { "01": [0, 0], "02": [1, 0], "03": [0, 0], "04": [1, 1] },
    },
    "bucket-2": {
      label: "Bucket 2",
      fixedGraspCount: 2,
      poses: { "01": [1, 0], "02": [1, 0], "03": [1, 0], "04": [1, 1] },
    },
    "bucket-3": {
      label: "Bucket 3",
      fixedGraspCount: 2,
      poses: { "01": [0, 0], "02": [0, 0], "03": [0, 0], "04": [0, 1] },
    },
    "cart-2": {
      label: "Cart 2",
      fixedGraspCount: 3,
      poses: { "01": [1, 0], "02": [0, 2], "03": [2, 1], "04": [2, 0] },
    },
    "cart-3": {
      label: "Cart 3",
      fixedGraspCount: 3,
      poses: { "01": [0, 0], "02": [0, 2], "03": [1, 1], "04": [2, 0] },
    },
    "chair-1": {
      label: "Chair 1",
      fixedGraspCount: 3,
      poses: { "01": [2, 0], "02": [0, 2], "03": [0, 1], "04": [2, 0] },
    },
    "chair-2": {
      label: "Chair 2",
      fixedGraspCount: 3,
      poses: { "01": [2, 0], "02": [0, 2], "03": [2, 1], "04": [2, 0] },
    },
    "chair-3": {
      label: "Chair 3",
      fixedGraspCount: 3,
      poses: { "01": [2, 0], "02": [2, 2], "03": [2, 1], "04": [2, 0] },
    },
    "walker-1": {
      label: "Walker 1",
      fixedGraspCount: 3,
      poses: { "01": [2, 0], "02": [2, 2], "03": [1, 1], "04": [2, 0] },
    },
    "walker-2": {
      label: "Walker 2",
      fixedGraspCount: 3,
      poses: { "01": [2, 0], "02": [1, 2], "03": [1, 1], "04": [1, 0] },
    },
    "walker-3": {
      label: "Walker 3",
      fixedGraspCount: 3,
      poses: { "01": [0, 0], "02": [1, 2], "03": [1, 1], "04": [2, 0] },
    },
  };

  const realWorldVideoDirectory = "media/results/real-world";
  // Grasp labels come from the gripper's contact point in each clip, with left defined from the seated position.
  const realWorldCatalog = {
    "chair-lab-demo": {
      label: "Chair 1",
      grasps: {
        pose1: "Backrest",
        pose2: "Left armrest",
        pose3: "Backrest",
        pose4: "Left armrest",
        pose5: "Backrest",
      },
    },
    "chair-lab-2-demo": {
      label: "Chair 2",
      grasps: {
        pose1: "Backrest",
        pose1_2: "Backrest",
        pose2: "Backrest",
        pose3: "Left armrest",
        pose4: "Left armrest",
        pose5: "Backrest",
      },
    },
    "bucket-demo": {
      label: "Bucket",
      grasps: {
        pose1: "Short edge",
        pose2: "Short edge",
        pose3: "Long edge",
        pose4: "Short edge",
        pose5: "Short edge",
      },
    },
    "walker-demo": {
      label: "Walker",
      grasps: {
        pose1: "Front crossbar",
        pose2: "Front crossbar",
        pose3: "Front crossbar",
        pose4: "Front crossbar",
        pose5: "Front crossbar",
      },
    },
  };

  function simulationVideoPath(object, targetSet, rollout, method, pose) {
    return `${simulationVideoDirectory}/target-set-${targetSet}-${object}-rollout-${rollout}-${method}-pose-${pose}.mp4`;
  }

  function simulationCards(object, targetSet) {
    const item = simulationCatalog[object];
    const [rankedPose, randomPose] = item.poses[targetSet];
    const cards = [
      {
        label: "Grasp-TAGS (Ours)",
        pose: rankedPose,
        source: simulationVideoPath(object, targetSet, "00", "grasp_ranking-ranked", rankedPose),
      },
      {
        label: "PPO_g + Random",
        pose: randomPose,
        source: simulationVideoPath(object, targetSet, "01", "grasp_ranking-random", randomPose),
      },
    ];

    for (let pose = 0; pose < item.fixedGraspCount; pose += 1) {
      cards.push({
        label: `PPO_i (g${pose + 1})`,
        pose,
        source: simulationVideoPath(object, targetSet, String(pose + 2).padStart(2, "0"), `ppo${pose}-fixed`, pose),
      });
    }

    return cards;
  }

  function realWorldCards(object, targetSet) {
    const demo = realWorldCatalog[object];
    const targetPose = Number(targetSet);
    const hasTwoTrials = object === "chair-lab-2-demo" && targetPose === 1;
    const clips = hasTwoTrials ? ["pose1", "pose1_2"] : [`pose${targetPose}`];
    const selection = `${demo.label}, Target Object Pose ${targetPose}`;

    return clips.map((clip, index) => {
      const grasp = `${demo.grasps[clip]} grasp`;
      const caption = hasTwoTrials ? `Trial ${index + 1} · ${grasp}` : grasp;
      return {
        label: `${selection}, ${caption}`,
        caption,
        source: `${realWorldVideoDirectory}/${object}/${clip}-goal-overlay.mp4`,
      };
    });
  }

  function createVideoCard({ label, pose, source, caption = label }) {
    const figure = document.createElement("figure");
    figure.className = "qualitative-video-card";

    if (caption) {
      const title = document.createElement("figcaption");
      title.className = "qualitative-video-card-title";
      title.textContent = caption;
      figure.append(title);
    }

    const grasp = pose === undefined ? null : `g${pose + 1}`;
    const video = document.createElement("video");
    video.autoplay = true;
    video.controls = true;
    video.defaultMuted = true;
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.setAttribute("aria-label", grasp ? `${label}, selected grasp ${grasp}` : label);

    const videoSource = document.createElement("source");
    videoSource.src = source;
    videoSource.type = "video/mp4";
    video.append(videoSource);
    figure.append(video);

    if (grasp) {
      const meta = document.createElement("p");
      meta.className = "qualitative-video-card-meta";
      meta.textContent = `Executed grasp: ${grasp}`;
      figure.append(meta);
    }

    return figure;
  }

  function initializeVideoFilter(comparisons, selector, renderVideoRow) {
    const buttons = comparisons.querySelectorAll(selector);
    buttons.forEach((button) => {
      button.addEventListener("click", () => {
        buttons.forEach((option) => {
          const selected = option === button;
          option.classList.toggle("is-active", selected);
          option.setAttribute("aria-pressed", String(selected));
        });
        renderVideoRow();
      });
    });
  }

  function initializeVideoComparisons(id, catalog, cardsForSelection) {
    const comparisons = document.getElementById(id);
    if (!comparisons) {
      return;
    }

    const grid = comparisons.querySelector(".qualitative-video-grid");
    const selection = comparisons.querySelector(".qualitative-video-selection");

    function renderVideoRow() {
      const object = comparisons.querySelector('[data-video-object][aria-pressed="true"]').dataset.videoObject;
      const targetSet = comparisons.querySelector('[data-video-target-set][aria-pressed="true"]').dataset.videoTargetSet;
      const cards = cardsForSelection(object, targetSet);

      grid.replaceChildren(...cards.map(createVideoCard));
      grid.style.setProperty("--video-columns", String(Math.min(cards.length, 3)));
      selection.textContent = `Showing ${catalog[object].label}, Target Object Pose ${Number(targetSet)}.`;
    }

    initializeVideoFilter(comparisons, "[data-video-object]", renderVideoRow);
    initializeVideoFilter(comparisons, "[data-video-target-set]", renderVideoRow);
    renderVideoRow();
  }

  document.addEventListener("DOMContentLoaded", () => {
    initializeVideoComparisons("simulation-rollouts", simulationCatalog, simulationCards);
    initializeVideoComparisons("real-world-deployment", realWorldCatalog, realWorldCards);
  });
})();
