# 11ty
11ty site

preview: npx @11ty/eleventy --serve

## Writing notes

A note without photos is a single file: `notes/<name>.md`.
A note with photos is a folder: `notes/<name>/index.md`, with its photos next to it.
Both are published at `/notes/<name>/`.

Copy full-size JPEG photos straight in (export iPhone HEIC as JPEG). The build makes the small
AVIF/WebP versions, and the originals, with their GPS data, are never published.

```md
![alt text](photo.jpg "caption shown under the photo")

![receipt](receipt.jpg "caption"){.thumb}      ← small thumbnail, for reference shots

![map](map.jpg "caption"){.medium}             ← half width, between a thumbnail and full size

{% gallery %}
![sashimi](sashimi.jpg "刺身")
![dessert](dessert.jpg "甜品")
{% endgallery %}                               ← grid of thumbnails, one photo per line
```

Clicking any photo opens it full screen; swipe or use the arrow keys to see all the note's photos.
A photo path that doesn't exist fails the build (add `eleventy:ignore` to an `<img>` to skip it).
