# Next steps, one per session

1. **Worker.** Balloons already simulate in a worker. Move `inflatedGeometry`, `coatGeometry`, `packedLetter` and `strandLetter` there too so long text never blocks typing.
2. **More materials.** Melted wax, carved wood with grain that follows the stroke, neon tube (reuse `centreLines`), fruit slices, flowers. Follow "Adding a material" in CLAUDE.md.
3. **Liquid splash.** A crown splash and free droplets where the pour lands, meshed as metaballs with the marching cubes already in `inflate.ts`.
4. **Props and floor.** Optional floor with soft reflection; a bowl, plate or fabric patch under the word.
5. **Contact physics.** Drop the letters with Rapier, let them settle against each other, bake the pose into the scene.
6. **Motion.** A slow turntable and a "pour" animation, exported as MP4 with WebCodecs.
7. **Prompt box.** A Worker route that turns "marshmallow, moody, 85mm" into a `Scene` patch, validated against `state.ts`.
