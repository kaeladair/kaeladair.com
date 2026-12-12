# Kael Adair

[kaeladair.com](https://kaeladair.com)

A single-screen night view of Los Angeles. Select **About** to travel from the overlook to the courtyard. **Overlook**, Escape and browser history take you back. The courtyard has its own [direct link](https://kaeladair.com/#about).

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
- The pool uses a reflected camera and a refracted view of the basin. Water, glass, passing cars, palms, coffee steam and the CRT display run in the browser.
- Reduced motion skips the camera move. A still view is available if WebGL 2 is unavailable.
- All runtime assets are served from the same origin. The site has no analytics or external font requests.

## Acknowledgments

[Urbanist](https://github.com/coreyhu/Urbanist) is distributed under the SIL Open Font License, included in the page. [Three.js](https://threejs.org/) uses the [MIT license](assets/three-LICENSE.txt). The quadcopter is based on [Holybro’s X500 V2](https://docs.holybro.com/drone-development-kit/px4-development-kit-x500v2), adapted for the scene.
