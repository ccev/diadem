import sharp from "sharp";

// Block SVG at the decoder even if the filename and Content-Type say it's a raster image.
sharp.block({ operation: ["VipsForeignLoadSvg"] });

export default sharp;
