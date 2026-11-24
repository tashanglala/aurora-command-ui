const TAU = Math.PI * 2;

export function drawAssemblyCharge(ctx, x, y, radius, intake, spin) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = "lighter";

  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 1.42);
  glow.addColorStop(0, "#287fd7b8");
  glow.addColorStop(.42, "#1653ab47");
  glow.addColorStop(1, "#11428900");
  ctx.globalAlpha = intake * .68;
  ctx.fillStyle = glow;
  ctx.fillRect(-radius * 1.42, -radius * 1.42, radius * 2.84, radius * 2.84);

  ctx.globalAlpha = intake * .56;
  ctx.strokeStyle = "#71ebff";
  ctx.lineWidth = Math.max(.65, radius * .008);
  ctx.beginPath();
  for (let i = 0; i < 5; i += 1) {
    const angle = spin + i * TAU / 5;
    const radiusAt = radius * (1.16 + .085 * (i % 3));
    ctx.moveTo(radiusAt * Math.cos(angle), radiusAt * Math.sin(angle));
    ctx.arc(0, 0, radiusAt, angle, angle + .49);
  }
  ctx.stroke();
  ctx.restore();
}

export function drawScatterWave(ctx, x, y, radius, age) {
  const progress = age / .65;
  const spread = 1 - (1 - progress) ** 3;
  const opacity = (1 - progress) ** 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalCompositeOperation = "lighter";

  for (let band = 0; band < 2; band += 1) {
    const radiusAt = radius * (.40 - band * .11 + spread * (1.78 - band * .27));
    ctx.globalAlpha = opacity * (band ? .35 : .78);
    ctx.strokeStyle = band ? "#4bd7ff" : "#aef7ff";
    ctx.lineWidth = Math.max(.75, radius * .017 * (1 - progress * .55)) / (1 + band);
    ctx.beginPath();
    for (let segment = 0; segment < 4; segment += 1) {
      const angle = segment * TAU / 4 + progress * (band ? -.18 : .32);
      ctx.moveTo(radiusAt * Math.cos(angle), radiusAt * Math.sin(angle));
      ctx.arc(0, 0, radiusAt, angle, angle + 1.36);
    }
    ctx.stroke();
  }
  ctx.restore();
}
