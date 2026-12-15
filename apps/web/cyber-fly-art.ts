// Dorsal view, head towards -Y. All joints are relative to the centre of the thorax.
const wing = new Path2D('M0 0 C8 0 19 14 22 36 C26 58 18 82 10 84 C-1 87 -8 68 -8 44 Q-8 13 0 0Z');
const veins = new Path2D(`
  M0 1 Q19 17 19 51 Q19 70 10 84 M1 3 Q10 21 9 43 L6 66 10 84
  M1 3 Q-5 14 1 34 L0 55 6 66 16 63 21 54 M-4 12 L6 18 14 16
  M1 34 L9 43 18 39 22 36 M0 55 L-7 63 M-8 44 L1 34 8 28 17 29
  M-2 78 Q4 73 6 66 M4 82 L6 66 M9 43 Q13 51 16 51 L19 51 M16 51 L16 63`);

function drawWing(c: CanvasRenderingContext2D, spread: number, tilt: number, opacity: number) {
  c.save();
  c.translate(14, -9);
  c.rotate(-spread);
  c.scale(tilt, 1);
  c.globalAlpha = opacity;
  const glass = c.createLinearGradient(-8, 10, 23, 57);
  glass.addColorStop(0, '#36637de6');
  glass.addColorStop(.21, '#a6d9edaa');
  glass.addColorStop(.43, '#77bdd253');
  glass.addColorStop(.56, '#f9f6d57a');
  glass.addColorStop(.74, '#7cb8dd66');
  glass.addColorStop(1, '#e1f7ff80');
  c.fillStyle = glass;
  c.fill(wing);
  c.strokeStyle = '#141718';
  c.lineWidth = 2.8;
  c.stroke(wing);
  c.strokeStyle = '#cc9a5d';
  c.lineWidth = 1.3;
  c.stroke(wing);
  c.strokeStyle = '#293a40';
  c.lineWidth = 1.2;
  c.stroke(veins);
  c.translate(-.45, -.5);
  c.strokeStyle = '#effbff';
  c.lineWidth = .55;
  c.stroke(veins);
  c.stroke(wing);
  c.restore();
}

function rod(c: CanvasRenderingContext2D, x: number, y: number, endX: number, endY: number, width: number) {
  c.save();
  c.translate(x, y);
  c.rotate(Math.atan2(endY - y, endX - x));
  const length = Math.hypot(endX - x, endY - y);
  const metal = c.createLinearGradient(0, -width, 0, width);
  metal.addColorStop(0, '#100d0b');
  metal.addColorStop(.27, '#e3aa5d');
  metal.addColorStop(.37, '#ffe5ac');
  metal.addColorStop(.53, '#654428');
  metal.addColorStop(.75, '#10161c');
  metal.addColorStop(1, '#7998a7');
  c.fillStyle = metal;
  c.strokeStyle = '#0b0b0c';
  c.lineWidth = 1.1;
  c.beginPath();
  c.moveTo(-width, -width);
  c.lineTo(length, -.62 * width);
  c.lineTo(length, .62 * width);
  c.lineTo(-width, width);
  c.closePath();
  c.fill();
  c.stroke();
  c.fillStyle = '#f7bc69';
  c.fillRect(1, -width, 1.6, width * 2);
  c.restore();
}

function joint(c: CanvasRenderingContext2D, x: number, y: number) {
  c.fillStyle = '#201c1b';
  c.strokeStyle = '#e8ad56';
  c.lineWidth = 1.2;
  c.beginPath();
  c.arc(x, y, 2.65, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  c.fillStyle = '#d2e8ed';
  c.fillRect(x - 1.4, y - 1.4, 1.6, 1.6);
}

function legs(c: CanvasRenderingContext2D, side: number, stride: number, speed: number, lift: number) {
  // Flies walk in alternating tripods. Front and rear legs share a phase
  // with the opposite middle leg. The return stroke lifts each knee.
  for (let row = -1; row <= 1; row++) {
    const phase = stride + (row === 0 ? Math.PI : 0) + (side < 0 ? Math.PI : 0);
    const swing = Math.max(0, Math.sin(phase)) * speed;
    const step = Math.cos(phase) * 10 * speed;
    const hipY = row * 11 - 2;
    const kneeX = (row === 1 ? 39 : 36 - Math.abs(row) * 6) + swing * 4 - lift * 8;
    const kneeY = hipY + row * 10 + step * .36 + lift * 8;
    const footX = (row === -1 ? 34 : 53) - lift * 14 - swing * 4;
    const footY = row * 42 + step + lift * (16 - row * 14);
    const ankleX = footX - (row === 0 ? 8 : 4);
    const ankleY = footY - row * 9 + 4;
    rod(c, 13, hipY, kneeX, kneeY, 3.2);
    rod(c, kneeX, kneeY, ankleX, ankleY, 2.35);
    rod(c, ankleX, ankleY, footX, footY, 1.5);
    rod(c, footX, footY, footX + 3, footY + (row || -1) * 4, 1);
    rod(c, footX, footY, footX - 1, footY + (row || -1) * 5, .8);
    joint(c, kneeX, kneeY);
  }
}

export function drawFly(c: CanvasRenderingContext2D, body: CanvasImageSource, time: number,
  stride: number, speed: number, lift: number) {
  c.setTransform(2, 0, 0, 2, 240, 240);
  c.clearRect(-120, -120, 240, 240);
  c.lineJoin = 'round';
  c.translate(Math.sin(stride) * speed, Math.cos(stride * 2) * speed * .65);
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    legs(c, side, stride, speed, lift);
    c.restore();
  }
  c.drawImage(body, -32, -46, 64, 96);
  // The membranes sweep back on landing. Sample several moments of
  // the wingbeat during flight to give the translucent tips motion blur.
  const beat = time * .103;
  const rest = .16 + .035 * Math.sin(time * .005) + .025 * Math.sin(stride) * speed;
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    if (lift > .08) {
      for (const previous of [.55, 1.1]) {
        drawWing(c, rest + lift * (1.06 + .42 * Math.sin(beat - previous)), .86, .23 * lift);
      }
    }
    drawWing(c, rest + lift * (1.06 + .42 * Math.sin(beat)), 1 - lift * .55 * Math.abs(Math.cos(beat)), 1 - lift * .3);
    joint(c, 14, -9);
    c.restore();
  }
}
