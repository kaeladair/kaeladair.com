# Kael Adair

[kaeladair.com](https://kaeladair.com)

A single-screen night view of Los Angeles. Select **About** to travel from the overlook to the courtyard. Select the CRT in the [courtyard](https://kaeladair.com/#about) to read the [profile](https://kaeladair.com/#computer). **Back** returns to the pool. **Home** returns to the city. The two camera moves support Escape, keyboard navigation and browser history.

## Building locally

Use Node.js 24 and the checked-in lockfile. The build has no server dependency.

```sh
npm ci
npm run build
npm test
python3 -m http.server 8000 --bind 127.0.0.1 --directory public
```

Open [localhost](http://127.0.0.1:8000/). The output goes to `public/`. Pushing to `main` runs the checks and deploys that directory with GitHub Pages.

## How it works

- The overlook uses layered artwork, canvas lighting, moving planes and wind-driven grass. It stays visible while the 3D resources load.
- The camera follows one path into a Three.js scene. A second camera frames the same geometry for phones. Baked Cycles lighting is projected onto the visible surfaces using depth maps for each camera position.
- The distant roofs, windows and streetlights use the courtyard’s camera, depth buffer and street coordinates. A worker generates the surrounding blocks deterministically. Light from the photographed skyline follows the same lens as the buildings.
- The camera follows a single acceleration and deceleration curve in both directions. Both the startup view and the live courtyard begin at the same moment in the water and foliage simulation.
- For an immediate first tap, a small 3D model and 17 procedural palms follow the same camera path and wind field as the full detail view. A single geometry pass tests visibility against the two nearest lighting views. The camera keeps the same model throughout the visible approach.
- Both camera stops are fixed. Desktop uses a visibility survey of the two lenses and their reflections. Phones load a separate mesh covering the room, both camera tracks, the curved CRT and the pool reflection. The two lenses share the same decoded geometry across rotations.
- Narrow phones request lighter artwork with the same target coordinates. The camera hands each prefetched response to the renderer once. The mobile renderer retains its travel atlas and uses a seven-frame light pack plus a separate final lighting map at the computer.
- Tapping the computer during loading starts the camera on the existing 3D courtyard mesh. The indoor renderer takes over on the same lens after it has drawn a frame. The page limits how far the camera can advance beyond the latest completed draw.
- On phones, a temporary worker converts the lighting images to RGBA in small strips so WebKit can upload the pixels without converting a full atlas during a frame. Older browsers can use the original image directly.
- The sky draws after solid geometry at rest. The desk uploads one image at a time, and the skyline pauses while indoors.
- If a travel image is late, the optical zoom eases forward until the streets are ready. The remaining camera move keeps its normal speed. On phones without offscreen WebGL the renderer pauses setup work during the return trip.
- The pool uses a reflected camera and a refracted view of the basin. Water, glass, passing cars, palms, coffee steam and the CRT display run in the browser.
- The desktop and mobile routes share one screen resolution from the final approach through the computer close-up. Four softly pulsing corners mark the CRT once the camera settles. The hit area follows the projected glass and stays at least 52 CSS pixels across. The corners hold still on hover, keyboard focus and reduced motion. Type on the screen is drawn from strokes and sampled on the curved mesh.
- Reduced motion skips the camera move. If 3D is unavailable, the complete desk backdrop decodes before the screen text appears. If both desktop images fail, the profile remains readable over the room. Back cancels pending changes.
- All runtime assets are served from the same origin. The site has no analytics or external font requests.

## Acknowledgments

[Urbanist](https://github.com/coreyhu/Urbanist) is distributed under the SIL Open Font License, included in the page. [Three.js](https://threejs.org/) uses the [MIT license](assets/three-LICENSE.txt). The quadcopter is based on [Holybro’s X500 V2](https://docs.holybro.com/drone-development-kit/px4-development-kit-x500v2), adapted for the scene.

The framed map uses a scan of the [1909 City and Suburban Street Map of Los Angeles](https://www.loc.gov/item/75693097/) from the Library of Congress. The smaller print uses a short excerpt from [Theodore Roosevelt’s 1910 speech at the Sorbonne](https://www.trlibrary.com/tr/quotes/citizenship). The two California art prints are original works for this scene.
