cat > README.md << 'EOF'
# Agricultural Drought Analysis for Nepal (Google Earth Engine)

A pure remote-sensing workflow in Google Earth Engine (GEE) for monitoring agricultural drought in Nepal using **VCI**, **TCI**, and **VHI**. No in-situ rainfall data is required.

The methodology is adapted from the study *"Remote sensing-based agricultural drought mapping in Northern Jordan using Landsat and MODIS data"*.

## Features

- Landsat-8 Collection 2 Level-2 processing (scale factors, NDVI, land surface temperature)
- MODIS MOD11A2 land surface temperature processing
- Drought indices: **NDVI, VCI, TCI, VHI**
- Monsoon-season (June–October) sample analysis
- Annual statistics for 2015–2021
- Drought area estimation by class (km²)
- Optional STI-FM image fusion function (Hazaymeh & Hassan, 2015)
- Export functions (GeoTIFF to Google Drive)
- Interactive map legend

## Indices

| Index | Formula |
|-------|---------|
| NDVI | (NIR − Red) / (NIR + Red) |
| VCI | (NDVI − NDVI_min) / (NDVI_max − NDVI_min) × 100 |
| TCI | (LST_max − LST) / (LST_max − LST_min) × 100 |
| VHI | 0.5 × VCI + 0.5 × TCI |

## Drought Classification

| Class | Index Value |
|-------|-------------|
| Extreme drought | 0 – 10 |
| Severe drought | 10 – 20 |
| Moderate drought | 20 – 30 |
| Mild drought | 30 – 50 |
| No drought | 50 – 100 |

## Data Sources

| Dataset | GEE Collection ID | Resolution |
|---------|-------------------|------------|
| Landsat-8 C2 L2 | `LANDSAT/LC08/C02/T1_L2` | 30 m, 16-day |
| MODIS LST | `MODIS/061/MOD11A2` | 1 km, 8-day |

## Requirements

- A [Google Earth Engine](https://earthengine.google.com/) account
- A Nepal boundary uploaded as a GEE asset

## Usage

1. Open the [GEE Code Editor](https://code.earthengine.google.com/).
2. Copy the contents of `scripts/nepal_drought_analysis.js` into a new script.
3. Upload your own Nepal boundary shapefile as an asset and update this line:

   ```javascript
   var nepal = ee.FeatureCollection("projects/YOUR_PROJECT/assets/Nepal");
   ```

4. Adjust the parameters if needed:

   ```javascript
   var START_DATE = '2015-01-01';
   var END_DATE = '2021-12-31';
   var ANALYSIS_YEAR = 2020;
   var CLOUD_THRESHOLD = 10;
   ```

5. Click **Run**.
6. To export results, uncomment the export calls near Section 13:

   ```javascript
   // exportVCI(2020);
   // exportTCI(2020);
   // exportVHI(2020);
   ```

   Then start the tasks from the **Tasks** tab.

## Known Limitations

- The Nepal asset path in the script is private and must be replaced with your own.
- Drought area counts are sampled at 1000 m scale but converted using 900 m² (30 m) pixels. Use `scale: 30` with the matching pixel area, or compute area with `ee.Image.pixelArea()`, for accurate km² values.
- VCI/TCI use global min/max across the whole study period, not per-pixel or per-season extremes.
- The STI-FM function is defined but not executed by default.

## Author

**Charan Bhattarai** (2026)

## License

Released under the [MIT License](LICENSE).

## Citation

If you use this code, please cite:

> Bhattarai, C. (2026). *Agricultural Drought Analysis for Nepal using Google Earth Engine*. GitHub repository.
EOF
