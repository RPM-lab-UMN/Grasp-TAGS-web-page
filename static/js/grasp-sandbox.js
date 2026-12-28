(() => {
  const vertexSource = `
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    uniform vec3 uRight, uUp, uView, uTranslation;
    uniform vec2 uTurn, uScale;
    uniform float uCenter;
    varying mediump vec3 vNormal;
    vec3 rotateZ(vec3 v) {
      return vec3(uTurn.x * v.x - uTurn.y * v.y, uTurn.y * v.x + uTurn.x * v.y, v.z);
    }
    void main() {
      vec3 p = rotateZ(aPosition) + uTranslation;
      vNormal = rotateZ(aNormal);
      gl_Position = vec4(dot(uRight, p) * uScale.x, (dot(uUp, p) - uCenter) * uScale.y,
                         -0.25 * dot(uView, p), 1.0);
    }`;

  const fragmentSource = `
    precision mediump float;
    uniform vec4 uColor;
    varying mediump vec3 vNormal;
    void main() {
      vec3 n = normalize(vNormal);
      float key = max(dot(n, normalize(vec3(-0.5, -0.75, 1.2))), 0.0);
      float rim = max(dot(n, normalize(vec3(0.6, 0.7, 0.65))), 0.0);
      gl_FragColor = vec4(uColor.rgb * (0.65 + 0.42 * key + 0.17 * rim), uColor.a);
    }`;

  const radians = Math.PI / 180;
  const azimuth = 217 * radians;
  const elevation = 34 * radians;
  const right = [-Math.sin(azimuth), Math.cos(azimuth), 0];
  const up = [-Math.cos(azimuth) * Math.sin(elevation), -Math.sin(azimuth) * Math.sin(elevation), Math.cos(elevation)];
  const view = [Math.cos(azimuth) * Math.cos(elevation), Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation)];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const offset = (p, v, length) => p.map((value, axis) => value + v[axis] * length);
  // The top of the chair mesh at each grasp area anchors the displayed jaw tips.
  const graspDisplayAnchors = {
    back: [0.35, 0, 0.8],
    handle_right: [0.0, 0.25, 0.65],
    handle_left: [0, -0.25, 0.65],
  };

  function makeRanker(model, data) {
    let cursor = model.vertexCount * 6;
    const layers = model.layers.map(([inputs, outputs]) => {
      const weights = data.subarray(cursor, cursor + inputs * outputs);
      cursor += inputs * outputs;
      const bias = data.subarray(cursor, cursor + outputs);
      cursor += outputs;
      return { inputs, outputs, weights, bias };
    });
    if (cursor !== data.length) throw new Error("Invalid chair or ranker data length.");
    return goal => model.grasps.map(({ features }) => {
      let values = Float32Array.from([...features, ...goal]);
      layers.forEach(({ inputs, outputs, weights, bias }, index) => {
        const next = new Float32Array(outputs);
        for (let row = 0; row < outputs; row++) {
          let sum = bias[row];
          for (let col = 0; col < inputs; col++) sum += weights[row * inputs + col] * values[col];
          next[row] = index === layers.length - 1 ? sum : Math.max(0, sum);
        }
        values = next;
      });
      return values[0];
    });
  }

  function createRenderer(canvas, vertices, vertexCount) {
    const gl = canvas.getContext("webgl", { alpha: true, antialias: true });
    if (!gl) throw new Error("The 3D sandbox requires WebGL.");
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    for (const [name, bytes] of [["aPosition", 0], ["aNormal", 12]]) {
      const attr = gl.getAttribLocation(program, name);
      gl.vertexAttribPointer(attr, 3, gl.FLOAT, false, 24, bytes);
      gl.enableVertexAttribArray(attr);
    }
    const uniforms = Object.fromEntries(
      ["Right", "Up", "View", "Translation", "Turn", "Scale", "Center", "Color"].map(
        key => [key, gl.getUniformLocation(program, `u${key}`)]
      )
    );
    gl.uniform3fv(uniforms.Right, right);
    gl.uniform3fv(uniforms.Up, up);
    gl.uniform3fv(uniforms.View, view);
    gl.enable(gl.DEPTH_TEST);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    return ({ width, height, scale, center }, [x, y, yaw]) => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(uniforms.Scale, 2 * scale / width, 2 * scale / height);
      gl.uniform1f(uniforms.Center, center);
      gl.uniform3f(uniforms.Translation, 0, 0, 0);
      gl.uniform2f(uniforms.Turn, 1, 0);
      gl.uniform4f(uniforms.Color, 0.40, 0.46, 0.54, 1);
      gl.drawArrays(gl.TRIANGLES, 0, vertexCount);

      gl.uniform3f(uniforms.Translation, x, y, 0);
      gl.uniform2f(uniforms.Turn, Math.cos(yaw), Math.sin(yaw));
      gl.uniform4f(uniforms.Color, 0.20, 0.52, 0.87, 0.77);
      // Blend only the nearest goal surface at each pixel, including at the origin.
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1, -1);
      gl.colorMask(false, false, false, false);
      gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
      gl.colorMask(true, true, true, true);
      gl.depthMask(false);
      gl.depthFunc(gl.EQUAL);
      gl.enable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    };
  }

  function stroke(context, points, color, width = 1) {
    context.beginPath();
    context.moveTo(...points[0]);
    for (const point of points.slice(1)) context.lineTo(...point);
    context.strokeStyle = color;
    context.lineWidth = width;
    context.stroke();
  }

  function drawGrid(context, project, limits) {
    const [[minX, maxX], [minY, maxY]] = limits;
    const grid = [0, 0.25, 0.5, 0.75, 1];
    for (const fraction of grid) {
      const x = minX + (maxX - minX) * fraction;
      const y = minY + (maxY - minY) * fraction;
      stroke(context, [project([x, minY, 0]), project([x, maxY, 0])], "#c6d6e6");
      stroke(context, [project([minX, y, 0]), project([maxX, y, 0])], "#c6d6e6");
    }
    stroke(context, [project([minX, 0, 0]), project([maxX, 0, 0])], "#8ba7c3", 1.2);
    stroke(context, [project([0, minY, 0]), project([0, maxY, 0])], "#8ba7c3", 1.2);
    context.fillStyle = "#3e5a74";
    context.font = "600 12px 'Noto Sans', sans-serif";
    for (const [label, world] of [["+X", [maxX + 0.1, 0, 0]], ["+Y", [0, maxY + 0.1, 0]]]) {
      const [x, y] = project(world);
      context.fillText(label, x - 8, y + 4);
    }
  }

  function drawGrasp(context, project, grasp, color) {
    const { id, opening, forward } = grasp;
    const fingerLength = 0.064;
    const halfOpening = 0.040;
    const [x, y, z] = graspDisplayAnchors[id];
    const jawTips = [x, y, z + 0.018 + Math.abs(opening[2]) * halfOpening];
    const position = offset(jawTips, forward, -fingerLength);
    const jaw1 = offset(position, opening, -halfOpening);
    const jaw2 = offset(position, opening, halfOpening);
    const palm = project(position);
    const tail = project(offset(position, forward, -0.115));
    const length = Math.hypot(palm[0] - tail[0], palm[1] - tail[1]);
    const dx = (palm[0] - tail[0]) / length;
    const dy = (palm[1] - tail[1]) / length;
    const tip = [palm[0] - dx * 2, palm[1] - dy * 2];
    const strokes = [
      [project(offset(jaw1, forward, fingerLength)), project(jaw1), project(jaw2), project(offset(jaw2, forward, fingerLength))],
      [tail, tip],
      [[tip[0] - 5 * dx + 3 * dy, tip[1] - 5 * dy - 3 * dx], tip, [tip[0] - 5 * dx - 3 * dy, tip[1] - 5 * dy + 3 * dx]],
    ];
    for (const points of strokes) stroke(context, points, "#ffffff", 5);
    for (const points of strokes) stroke(context, points, color, 2.6);
  }

  function scoreColor(score, lo, hi) {
    const ratio = hi - lo < 1e-5 ? 0.5 : (score - lo) / (hi - lo);
    const red = [172, 41, 59], amber = [155, 97, 9], green = [12, 121, 67];
    const [start, end, t] = ratio <= 0.5 ? [red, amber, ratio * 2] : [amber, green, ratio * 2 - 1];
    return `rgb(${start.map((v, i) => Math.round(v + t * (end[i] - v))).join(",")})`;
  }

  function setup(root) {
    const status = root.querySelector("[data-status]");
    const viewElement = root.querySelector(".grasp-sandbox-view");
    const layer = name => root.querySelector(`[data-${name}]`);
    const gridCanvas = layer("grid"), sceneCanvas = layer("scene"), markersCanvas = layer("markers");
    const canvases = [gridCanvas, sceneCanvas, markersCanvas];
    const grid = gridCanvas.getContext("2d"), markers = markersCanvas.getContext("2d");
    const controls = layer("controls"), dragArea = layer("drag-goal");
    const inputs = [...controls.querySelectorAll("input")];
    const outputs = inputs.map(input => root.querySelector(`[data-value="${input.dataset.axis}"]`));
    const defaults = inputs.map(input => input.value);
    const chair = window.graspSandboxChair;
    if (!chair) throw new Error("Check that static/sandbox/chair-lab.js is included with the page.");
    const { model, packed } = chair;
    const bytes = Uint8Array.from(atob(packed), character => character.charCodeAt(0));
    const data = new Float32Array(bytes.buffer);
    const scoreGoal = makeRanker(model, data);
    const render = createRenderer(sceneCanvas, data.subarray(0, model.vertexCount * 6), model.vertexCount);
    const [min, max] = model.bounds;
    const corners = min.map((value, i) => [value, max[i]]);
    const vectors = [1, 1, 1 / radians];
    const controlLimits = model.limits.map((limit, i) => limit.map(v => Math.round(v * vectors[i] * 100) / 100));
    const clamp = (v, axis) => Math.min(controlLimits[axis][1], Math.max(controlLimits[axis][0], v));
    inputs.forEach((input, i) => { [input.min, input.max] = controlLimits[i]; });

    const list = layer("scores");
    const rows = model.grasps.map(({ label }) => {
      const row = document.createElement("li");
      const name = document.createElement("span");
      const score = document.createElement("strong");
      name.textContent = label;
      score.className = "grasp-sandbox-score";
      row.append(name, score);
      list.append(row);
      return { row, score };
    });
    let geometry;
    let drag;
    let frame = 0;
    let ranked = -1;

    function project(p) {
      const { width, height, scale, center } = geometry;
      return [width / 2 + dot(right, p) * scale, height / 2 + (center - dot(up, p)) * scale];
    }

    function placeDragArea([x, y, yaw]) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const points = corners[0].flatMap(a => corners[1].flatMap(b => corners[2].map(z =>
        project([x + c * a - s * b, y + s * a + c * b, z])
      )));
      const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
      Object.assign(dragArea.style, {
        left: `${Math.min(...xs)}px`, top: `${Math.min(...ys)}px`,
        width: `${Math.max(...xs) - Math.min(...xs)}px`, height: `${Math.max(...ys) - Math.min(...ys)}px`,
      });
    }

    function update() {
      frame = 0;
      const raw = inputs.map(input => Number(input.value));
      const goal = [raw[0], raw[1], raw[2] * radians];
      const scores = scoreGoal(goal);
      const lo = Math.min(...scores), hi = Math.max(...scores);
      const winner = scores.indexOf(hi);
      outputs.forEach((output, i) => { output.textContent = i === 2 ? `${raw[i]}°` : `${raw[i].toFixed(2)} m`; });
      render(geometry, goal);
      placeDragArea(goal);
      markers.clearRect(0, 0, geometry.width, geometry.height);
      markers.lineJoin = "round";
      markers.lineCap = "round";
      rows.forEach(({ row, score }, i) => {
        const color = scoreColor(scores[i], lo, hi);
        row.style.setProperty("--grasp-color", color);
        row.classList.toggle("is-selected", i === winner);
        score.textContent = scores[i].toFixed(2);
        drawGrasp(markers, project, model.grasps[i], color);
      });
      if (winner !== ranked) {
        status.textContent = `${model.grasps[winner].label} ranks highest for this goal.`;
        ranked = winner;
      }
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }

    function resize() {
      const { width, height } = viewElement.getBoundingClientRect();
      if (!width || !height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (const canvas of canvases) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      grid.setTransform(dpr, 0, 0, dpr, 0, 0);
      markers.setTransform(dpr, 0, 0, dpr, 0, 0);
      const floor = model.limits[0].flatMap(x => model.limits[1].map(y => [x, y, 0]));
      const groundU = floor.map(p => dot(right, p));
      const groundV = floor.map(p => dot(up, p));
      const radius = Math.hypot(...corners.slice(0, 2).map(([lo, hi]) => Math.max(-lo, hi)));
      const xSpan = Math.max(...groundU) - Math.min(...groundU) + 2 * radius;
      const yMin = Math.min(...groundV) - radius * Math.sin(elevation);
      const yMax = Math.max(...groundV) + radius * Math.sin(elevation) + max[2] * up[2];
      geometry = {
        width, height, center: (yMax + yMin) / 2,
        scale: Math.min((width - 20) / xSpan, (height - 38) / (yMax - yMin)),
      };
      drawGrid(grid, project, model.limits);
      schedule();
    }

    inputs.forEach(input => input.addEventListener("input", schedule));
    layer("reset").addEventListener("click", () => {
      inputs.forEach((input, i) => { input.value = defaults[i]; });
      schedule();
    });
    dragArea.addEventListener("pointerdown", event => {
      if (event.button !== 0 || drag) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, start: inputs.map(input => Number(input.value)) };
      dragArea.setPointerCapture(event.pointerId);
    });
    dragArea.addEventListener("pointermove", event => {
      if (drag?.id !== event.pointerId) return;
      const u = (event.clientX - drag.x) / geometry.scale;
      const v = -(event.clientY - drag.y) / geometry.scale;
      const det = right[0] * up[1] - right[1] * up[0];
      inputs[0].value = clamp(drag.start[0] + (u * up[1] - right[1] * v) / det, 0).toFixed(2);
      inputs[1].value = clamp(drag.start[1] + (right[0] * v - u * up[0]) / det, 1).toFixed(2);
      schedule();
    });
    dragArea.addEventListener("lostpointercapture", () => { drag = null; });
    controls.disabled = false;
    dragArea.hidden = false;
    status.classList.add("is-ready");
    resize();
    new ResizeObserver(resize).observe(viewElement);
  }

  const root = document.querySelector("#grasp-sandbox");
  if (root) {
    try {
      setup(root);
    } catch (error) {
      const status = root.querySelector("[data-status]");
      status.textContent = `The grasp sandbox could not start. ${error.message}`;
      status.classList.add("is-error");
    }
  }
})();
