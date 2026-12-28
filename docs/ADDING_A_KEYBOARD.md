# Adding a keyboard

This guide is for keyboards that support the VIA protocol. The S98 does not: see `src/device/s98.js`, `src/device/s98-driver.js`, `src/clock.js` and `src/keyboards/rk-s98.js`. Each one is described in a single file inside `src/keyboards/`.

1. Copy `src/keyboards/rk-r65.js` and give it a new name and `id`.
2. Set `usb` with the vendor and product IDs. The usage page and usage are almost always `0xff60` and `0x61`.
3. Set `matrix` with the number of rows and columns.
4. Describe the keys in `ROWS`, as they are placed on the desk. Each key is `[id, matrix row, matrix column, width, factory code]`. A normal key has a width of 1.
5. Name the layers in `layers`, in order.
6. Set `lighting` with the channel and value numbers. Use the ones in the manufacturer's VIA definition.
7. Set `knob` to `null` if there is none.
8. Add the codes that only this keyboard understands in `codes`. Leave out any code you are not sure about: the app shows its number instead.
9. Read the keyboard as it came from the factory and store it in `factory`. Reset writes these values.
10. List in `twins` the layers that share most keys, in `lockedLayers` the ones that must never be edited, and in `mainLayers` the ones shown first.
11. Add the file to the list in `src/keyboards/index.js`.
12. Add tests like the ones for the R65, using data read from a real keyboard.

The drawing is currently made for rows that add up to 16 units and 5 rows. The connection screen also shows the R65. Both need changes in `src/ui/` for a keyboard of another shape.

## Names in other languages

The meanings in `codes` are the English ones. Add each new one to every file in `src/locales/keys/`. The tests say which are missing.
