Isometric garden tileset, cut from the reference image at its native pixel resolution (about 237x158 art pixels).
Tile: 32x16 diamond. ground.png = 3 grass variants.
plants/<name>.png = one sheet per plant. 6 rows (seed, sprout, seedling, young, budding, mature) x 12 columns (wind sway loop).
plants_x4/ = the same sheets scaled 4x with nearest-neighbour. fences/ = 3 fence types.
atlas.json: cell = frame size, anchor = the pixel that sits on the ground point (bottom of the plant), fps = suggested sway speed,
scene = where each object stands in the original image. Open preview.html to see it animate.
Tree bottoms are flat so they sit cleanly on tiles.
