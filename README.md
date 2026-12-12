# Kael Adair

[kaeladair.com](https://kaeladair.com)

A single-screen night view of Los Angeles. Select **About** to travel from the overlook to the courtyard. Select the CRT in the [courtyard](https://kaeladair.com/#about) to read the [profile](https://kaeladair.com/#computer). **Back** returns to the pool. **Home** returns to the city. The two camera moves support Escape, keyboard navigation and browser history.

After arriving, drag with a mouse or a finger to look around the courtyard or desk. Click the CRT again to center it. If it’s out of sight, double-tap the view or press **R**. The arrow keys also turn the camera.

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
- Three fixed viewpoints reuse the mesh and lighting projected from each eye. Compact visibility masks limit each turn to the relevant groups of triangles. The desk uploads one image at a time.
- The pool uses a reflected camera and a refracted view of the basin. Water, glass, passing cars, palms, coffee steam and the CRT display run in the browser.
- The desktop and mobile routes share one screen resolution from the final approach through the computer close-up. The CRT hit area follows the projected glass. Type on the screen is drawn from strokes and sampled on the curved mesh.
- Reduced motion skips the camera move. A still view is available if WebGL 2 is unavailable.
- All runtime assets are served from the same origin. The site has no analytics or external font requests.

## Acknowledgments

[Urbanist](https://github.com/coreyhu/Urbanist) is distributed under the SIL Open Font License, included in the page. [Three.js](https://threejs.org/) uses the [MIT license](assets/three-LICENSE.txt). The quadcopter is based on [Holybro’s X500 V2](https://docs.holybro.com/drone-development-kit/px4-development-kit-x500v2), adapted for the scene.
