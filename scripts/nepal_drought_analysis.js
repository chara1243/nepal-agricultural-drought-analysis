/**
 * Agricultural Drought Analysis for Nepal
 * Based on: "Remote sensing-based agricultural drought mapping in Northern Jordan using Landsat and MODIS data"
 *
 * Pure Remote Sensing - NO in-situ rainfall data required
 * Implements: VCI, TCI, VHI indices for drought monitoring
 *
 * Author: Adapted for Nepal
 * Data: Landsat-8, MODIS (freely available on GEE)
 */

// ============================================
// SECTION 1: USER INPUT PARAMETERS
// ============================================

// Nepal boundary shapefile from GEE Assets
var nepal = ee.FeatureCollection("projects/mygeepr/assets/Nepal");

// Study period
var START_DATE = '2015-01-01';
var END_DATE = '2021-12-31';

// Analysis period ( monsoon season in Nepal)
var ANALYSIS_YEAR = 2020;
var ANALYSIS_MONTH_START = 6;  // June
var ANALYSIS_MONTH_END = 10;    // October

// Cloud cover threshold
var CLOUD_THRESHOLD = 10; // percentage

// ============================================
// SECTION 2: LOAD AND VISUALIZE STUDY AREA
// ============================================

Map.centerObject(nepal, 7);
Map.addLayer(nepal, {color: 'FF0000', fillColor: '00000000', width: 2}, 'Nepal Boundary');

// Calculate area
var area = nepal.geometry().area().divide(1000000);
print('Study Area (km²):', area);

// ============================================
// SECTION 3: LOAD SATELLITE DATA
// ============================================

// Load Landsat-8 Collection 2 Level-2
var landsat8 = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2')
  .filterBounds(nepal)
  .filterDate(START_DATE, END_DATE)
  .filter(ee.Filter.lt('CLOUD_COVER', CLOUD_THRESHOLD));

// Load MODIS Land Surface Temperature
var modisLST = ee.ImageCollection('MODIS/061/MOD11A2')
  .filterBounds(nepal)
  .filterDate(START_DATE, END_DATE);

print('Landsat-8 images:', landsat8.size());
print('MODIS LST images:', modisLST.size());

// ============================================
// SECTION 4: PROCESS LANDSAT DATA
// ============================================

/**
 * Apply scale factors to Landsat-8 Collection 2 data
 * Reference: https://developers.google.com/earth-engine/datasets/catalog/LANDSAT_LC08_C02/T1_L2
 */
function applyScaleFactors(image) {
  var opticalBands = image.select('SR_B.').multiply(0.0000275).add(-0.2);
  var thermalBand = image.select('ST_B10').multiply(0.00341802).add(-273.15).rename('Temperature');
  return image.addBands(opticalBands, null, true).addBands(thermalBand, null, true);
}

/**
 * Calculate NDVI
 * NDVI = (NIR - Red) / (NIR + Red)
 */
function addNDVI(image) {
  var ndvi = image.normalizedDifference(['SR_B5', 'SR_B4']).rename('NDVI');
  return image.addBands(ndvi);
}

// Process Landsat images
var landsatProcessed = landsat8
  .map(applyScaleFactors)
  .map(addNDVI)
  .select(['SR_B4', 'SR_B5', 'Temperature', 'NDVI']);

// ============================================
// SECTION 5: PROCESS MODIS DATA
// ============================================

/**
 * Rescale MODIS LST to Celsius
 */
function processModisLST(image) {
  var lst = image.select('LST_Day_1km').multiply(0.02).subtract(273.15).rename('LST');
  return image.addBands(lst);
}

var modisProcessed = modisLST.map(processModisLST);

// ============================================
// SECTION 6: CALCULATE GLOBAL MIN/MAX FOR INDICES
// ============================================

// Calculate min/max NDVI from all Landsat images
var ndviMin = landsatProcessed.select('NDVI').min();
var ndviMax = landsatProcessed.select('NDVI').max();

// Calculate min/max Temperature from all Landsat images
var tempMin = landsatProcessed.select('Temperature').min();
var tempMax = landsatProcessed.select('Temperature').max();

print('NDVI Range:', ndviMin, ndviMax);
print('Temperature Range:', tempMin, tempMax);

// ============================================
// SECTION 7: CALCULATE DROUGHT INDICES
// ============================================

/**
 * Calculate VCI (Vegetation Condition Index)
 * VCI = (NDVI - NDVI_min) / (NDVI_max - NDVI_min) * 100
 */
function calculateVCI(image) {
  var vci = image.expression(
    '((NDVI - min) / (max - min)) * 100', {
      'NDVI': image.select('NDVI'),
      'min': ndviMin,
      'max': ndviMax
    }
  ).rename('VCI');
  return vci;
}

/**
 * Calculate TCI (Temperature Condition Index)
 * TCI = (LST_max - LST) / (LST_max - LST_min) * 100
 */
function calculateTCI(image) {
  var tci = image.expression(
    '((max - Temp) / (max - min)) * 100', {
      'Temp': image.select('Temperature'),
      'min': tempMin,
      'max': tempMax
    }
  ).rename('TCI');
  return tci;
}

/**
 * Calculate VHI (Vegetation Health Index)
 * VHI = 0.5 * VCI + 0.5 * TCI
 */
function calculateVHI(vciImage, tciImage) {
  var vhi = vciImage.expression(
    '(0.5 * VCI) + (0.5 * TCI)', {
      'VCI': vciImage.select('VCI'),
      'TCI': tciImage.select('TCI')
    }
  ).rename('VHI');
  return vhi;
}

// ============================================
// SECTION 8: SAMPLE ANALYSIS (Monsoon Season 2020)
// ============================================

// Filter for monsoon season
var sampleStart = ee.Date.fromYMD(ANALYSIS_YEAR, ANALYSIS_MONTH_START, 1);
var sampleEnd = ee.Date.fromYMD(ANALYSIS_YEAR, ANALYSIS_MONTH_END, 30);

var landsatSample = landsatProcessed
  .filterDate(sampleStart, sampleEnd)
  .median();

// Calculate drought indices for sample period
var vciSample = calculateVCI(landsatSample);
var tciSample = calculateTCI(landsatSample);
var vhiSample = calculateVHI(vciSample, tciSample);

// Clip to Nepal boundary
var vciClipped = vciSample.clip(nepal);
var tciClipped = tciSample.clip(nepal);
var vhiClipped = vhiSample.clip(nepal);

// ============================================
// SECTION 9: VISUALIZATION
// ============================================

var droughtVisParams = {
  min: 0,
  max: 100,
  palette: [
    '8B0000',  // Extreme Drought (0-10)
    'FF0000',  // Severe Drought (10-20)
    'FFA500',  // Moderate Drought (20-30)
    'FFFF00',  // Mild Drought (30-50)
    '9ACD32',  // No Drought (50-100)
    '006400'   // Excellent (80-100)
  ]
};

// Add layers to map
Map.addLayer(vciClipped, droughtVisParams, 'VCI - Monsoon ' + ANALYSIS_YEAR);
Map.addLayer(tciClipped, droughtVisParams, 'TCI - Monsoon ' + ANALYSIS_YEAR);
Map.addLayer(vhiClipped, droughtVisParams, 'VHI - Monsoon ' + ANALYSIS_YEAR);

// ============================================
// SECTION 10: ANNUAL DROUGHT ASSESSMENT (2015-2021)
// ============================================

/**
 * Calculate annual drought statistics
 */
function calculateAnnualStats(year) {
  var yearStart = ee.Date.fromYMD(year, 1, 1);
  var yearEnd = ee.Date.fromYMD(year, 12, 31);

  // Create annual composite
  var annualImage = landsatProcessed
    .filterDate(yearStart, yearEnd)
    .median();

  // Calculate indices
  var annualVCI = calculateVCI(annualImage).clip(nepal);
  var annualTCI = calculateTCI(annualImage).clip(nepal);
  var annualVHI = calculateVHI(annualVCI, annualTCI).clip(nepal);

  // Get mean values
  var vciMean = annualVCI.reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: nepal.geometry(),
    scale: 1000
  }).get('VCI');

  var tciMean = annualTCI.reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: nepal.geometry(),
    scale: 1000
  }).get('TCI');

  var vhiMean = annualVHI.reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: nepal.geometry(),
    scale: 1000
  }).get('VHI');

  return ee.Feature(null, {
    'year': year,
    'VCI_mean': vciMean,
    'TCI_mean': tciMean,
    'VHI_mean': vhiMean
  });
}

// Calculate for all years
var years = ee.List([2015, 2016, 2017, 2018, 2019, 2020, 2021]);
var annualStats = years.map(calculateAnnualStats);

print('===========================================');
print('ANNUAL DROUGHT STATISTICS (2015-2021)');
print('===========================================');
print(annualStats);

// ============================================
// SECTION 11: DROUGHT AREA ESTIMATION
// ============================================

/**
 * Calculate area under each drought class
 */
function calculateDroughtAreas(year) {
  var yearStart = ee.Date.fromYMD(year, 1, 1);
  var yearEnd = ee.Date.fromYMD(year, 12, 31);

  var annualImage = landsatProcessed
    .filterDate(yearStart, yearEnd)
    .median();

  var annualVCI = calculateVCI(annualImage).clip(nepal);

  // Calculate pixel count for each drought class
  var totalArea = nepal.geometry().area().divide(1e6);

  // No Drought (VCI >= 50)
  var noDroughtCount = annualVCI.gte(50).reduceRegion({
    reducer: ee.Reducer.sum(),
    geometry: nepal.geometry(),
    scale: 1000
  }).get('VCI');

  // Mild Drought (30 <= VCI < 50)
  var mildDroughtCount = annualVCI.gte(30).and(annualVCI.lt(50)).reduceRegion({
    reducer: ee.Reducer.sum(),
    geometry: nepal.geometry(),
    scale: 1000
  }).get('VCI');

  // Moderate Drought (20 <= VCI < 30)
  var moderateDroughtCount = annualVCI.gte(20).and(annualVCI.lt(30)).reduceRegion({
    reducer: ee.Reducer.sum(),
    geometry: nepal.geometry(),
    scale: 1000
  }).get('VCI');

  // Severe Drought (10 <= VCI < 20)
  var severeDroughtCount = annualVCI.gte(10).and(annualVCI.lt(20)).reduceRegion({
    reducer: ee.Reducer.sum(),
    geometry: nepal.geometry(),
    scale: 1000
  }).get('VCI');

  // Extreme Drought (VCI < 10)
  var extremeDroughtCount = annualVCI.lt(10).reduceRegion({
    reducer: ee.Reducer.sum(),
    geometry: nepal.geometry(),
    scale: 1000
  }).get('VCI');

  // Convert pixel count to area (each pixel = 900 m² at 30m resolution)
  var toArea = function(count) {
    return ee.Number(ee.Algorithms.If(count, count, 0)).multiply(900).divide(1e6);
  };

  return ee.Feature(null, {
    'year': year,
    'no_drought_km2': toArea(noDroughtCount),
    'mild_drought_km2': toArea(mildDroughtCount),
    'moderate_drought_km2': toArea(moderateDroughtCount),
    'severe_drought_km2': toArea(severeDroughtCount),
    'extreme_drought_km2': toArea(extremeDroughtCount)
  });
}

// Calculate drought areas
var droughtAreas = years.map(calculateDroughtAreas);
print('===========================================');
print('DROUGHT AREA ESTIMATION (km²)');
print('===========================================');
print(droughtAreas);

// ============================================
// SECTION 12: STI-FM IMAGE FUSION (Optional)
// ============================================

/**
 * Spatio-Temporal Image Fusion Model (STI-FM)
 * Based on: Hazaymeh & Hassan (2015)
 * Generates synthetic 30m resolution images
 */
function runSTIFM(MODIS_t1, MODIS_t2, Landsat_t1) {
  // Resample MODIS to 30m
  var modisT1Resampled = MODIS_t1.resample('bilinear').reproject({
    crs: 'EPSG:4326',
    scale: 30
  });
  var modisT2Resampled = MODIS_t2.resample('bilinear').reproject({
    crs: 'EPSG:4326',
    scale: 30
  });

  // Calculate temporal change
  var temporalChange = modisT2Resampled.subtract(modisT1Resampled);

  // Generate synthetic Landsat
  var syntheticLandsat = Landsat_t1.add(temporalChange);

  return syntheticLandsat;
}

print('STI-FM function defined - ready for image fusion');

// ============================================
// SECTION 13: EXPORT FUNCTIONS
// ============================================

/**
 * Export VCI image to Google Drive
 */
function exportVCI(year) {
  var yearStart = ee.Date.fromYMD(year, 1, 1);
  var yearEnd = ee.Date.fromYMD(year, 12, 31);
  var annualImage = landsatProcessed.filterDate(yearStart, yearEnd).median();
  var annualVCI = calculateVCI(annualImage).clip(nepal);

  Export.image.toDrive({
    image: annualVCI,
    description: 'VCI_' + year + '_Nepal',
    folder: 'Nepal_Drought_Analysis',
    fileNamePrefix: 'VCI_' + year,
    region: nepal.geometry(),
    scale: 30,
    crs: 'EPSG:4326',
    maxPixels: 1e13
  });
}

/**
 * Export TCI image to Google Drive
 */
function exportTCI(year) {
  var yearStart = ee.Date.fromYMD(year, 1, 1);
  var yearEnd = ee.Date.fromYMD(year, 12, 31);
  var annualImage = landsatProcessed.filterDate(yearStart, yearEnd).median();
  var annualTCI = calculateTCI(annualImage).clip(nepal);

  Export.image.toDrive({
    image: annualTCI,
    description: 'TCI_' + year + '_Nepal',
    folder: 'Nepal_Drought_Analysis',
    fileNamePrefix: 'TCI_' + year,
    region: nepal.geometry(),
    scale: 30,
    crs: 'EPSG:4326',
    maxPixels: 1e13
  });
}

/**
 * Export VHI image to Google Drive
 */
function exportVHI(year) {
  var yearStart = ee.Date.fromYMD(year, 1, 1);
  var yearEnd = ee.Date.fromYMD(year, 12, 31);
  var annualImage = landsatProcessed.filterDate(yearStart, yearEnd).median();
  var annualVCI = calculateVCI(annualImage);
  var annualTCI = calculateTCI(annualImage);
  var annualVHI = calculateVHI(annualVCI, annualTCI).clip(nepal);

  Export.image.toDrive({
    image: annualVHI,
    description: 'VHI_' + year + '_Nepal',
    folder: 'Nepal_Drought_Analysis',
    fileNamePrefix: 'VHI_' + year,
    region: nepal.geometry(),
    scale: 30,
    crs: 'EPSG:4326',
    maxPixels: 1e13
  });
}

// Uncomment to run exports:
// exportVCI(2020);
// exportTCI(2020);
// exportVHI(2020);

// ============================================
// SECTION 14: LEGEND
// ============================================

function createLegend() {
  var legend = ui.Panel({
    style: {
      position: 'bottom-left',
      padding: '8px 15px',
      backgroundColor: 'white'
    }
  });

  var legendTitle = ui.Label({
    value: 'Drought Classification (VCI/TCI/VHI)',
    style: {fontWeight: 'bold', fontSize: '16px', margin: '0 0 10px 0'}
  });
  legend.add(legendTitle);

  var droughtClasses = [
    {label: 'No Drought (50-100)', color: '9ACD32'},
    {label: 'Mild Drought (30-50)', color: 'FFFF00'},
    {label: 'Moderate Drought (20-30)', color: 'FFA500'},
    {label: 'Severe Drought (10-20)', color: 'FF0000'},
    {label: 'Extreme Drought (0-10)', color: '8B0000'}
  ];

  droughtClasses.forEach(function(item) {
    var colorBox = ui.Label({
      style: {
        backgroundColor: item.color,
        padding: '10px',
        margin: '2px 0',
        width: '30px'
      }
    });
    var description = ui.Label({
      value: item.label,
      style: {margin: '0 0 0 10px', fontSize: '12px'}
    });
    var row = ui.Panel({
      widgets: [colorBox, description],
      layout: ui.Panel.Layout.Flow('horizontal')
    });
    legend.add(row);
  });

  Map.add(legend);
}

createLegend();

// ============================================
// SECTION 15: SUMMARY
// ============================================

print('===========================================');
print('AGRICULTURAL DROUGHT ANALYSIS - NEPAL');
print('Based on: Jordan Study Methodology');
print('===========================================');
print('');
print('DATA SOURCES:');
print('1. Landsat-8 Collection 2 Level-2 (30m, 16-day)');
print('2. MODIS MOD11A2 (1000m, 8-day)');
print('3. Nepal Boundary: projects/mygeepr/assets/Nepal');
print('');
print('INDICES CALCULATED:');
print('• NDVI - Normalized Difference Vegetation Index');
print('• VCI  - Vegetation Condition Index');
print('• TCI  - Temperature Condition Index');
print('• VHI  - Vegetation Health Index');
print('');
print('NOTE: Pure remote sensing analysis - no rainfall data required');
print('===========================================');

// ============================================
// END OF SCRIPT
// ============================================
