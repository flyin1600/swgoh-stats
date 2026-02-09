const ComlinkStub = require('@swgoh-utils/comlink');
const JSZip = require('jszip');
const BaseDataSource = require('./BaseDataSource');

const INCLUDE_PVE_UNITS = false;

/**
 * Data source implementation that fetches game data from a swgoh-comlink server.
 * This is the original data fetching mechanism used by swgoh-stats.
 */
module.exports = class ComlinkDataSource extends BaseDataSource {
  constructor(options = {}) {
    super(options);

    this.useSegments = (options.useSegments && options.useSegments === "true") ? true : false;
    this.useUnzip = (options.useUnzip && options.useUnzip === "true") ? true : false;

    this.clientStub = new ComlinkStub({
      url: options.url || 'http://localhost:3000',
      accessKey: options.accessKey || '',
      secretKey: options.secretKey || ''
    });
  }

  /**
   * Fetch metadata from the comlink server.
   * @returns {Promise<Object>} Metadata object from comlink
   */
  async fetchMetadata() {
    return await this.clientStub.getMetaData();
  }

  /**
   * Normalize comlink metadata into standard format.
   * Comlink metadata is already in the correct format, so just pass it through.
   * @param {Object} rawMetadata - Metadata from comlink
   * @returns {Object} Normalized metadata
   */
  normalizeMetadata(rawMetadata) {
    return {
      latestGamedataVersion: rawMetadata.latestGamedataVersion,
      latestLocalizationBundleVersion: rawMetadata.latestLocalizationBundleVersion
    };
  }

  /**
   * Fetch game data from comlink server.
   * Supports both segment-based and full fetching based on configuration.
   * @param {string} versionString - The version of game data to fetch
   * @returns {Promise<Object>} Game data object
   */
  async fetchGameData(versionString) {
    let gameData;

    if (this.useSegments) {
      const { GameDataSegment } = await this.clientStub.getEnums();

      const collections = [
        'equipment',
        'relicTierDefinition',
        'skill',
        'statModSet',
        'statProgression',
        'table',
        'units',
        'xpTable'
      ];

      gameData = {};

      const segments = Object.entries(GameDataSegment);
      let found = 0;
      for (let i = 0; i < segments.length - 1; i++) {
        const [key, val] = segments[i];

        if (!val) continue;
        const data = await this.clientStub.getGameData(versionString, INCLUDE_PVE_UNITS, val);

        for (const collection of collections) {
          if (!gameData[collection] && data[collection] && data[collection].length > 0) {
            console.log(`Found ${collection} in segment ${val}`);
            gameData[collection] = data[collection];
            found++;
          }
        }

        if (found === collections.length) {
          console.log(`Found all data collections by segment ${val}, no need to continue`);
          break;
        }
      }
    } else {
      console.log(`Fetching game data without using segments parameter`);
      gameData = await this.clientStub.getGameData(versionString, INCLUDE_PVE_UNITS);
    }

    return gameData;
  }

  /**
   * Fetch localization bundle from comlink server.
   * Handles both zipped and unzipped localization data.
   * @param {string} versionString - The version of localization data to fetch
   * @returns {Promise<Object>} Localization bundle with language files
   */
  async fetchLocalizationBundle(versionString) {
    const unzip = this.useUnzip;
    let localizationBundle = await this.clientStub.getLocalizationBundle(versionString, unzip);

    if (!unzip) {
      const zipped = await (new JSZip())
        .loadAsync(Buffer.from(localizationBundle.localizationBundle, 'base64'), { base64: true });
      localizationBundle = Object.entries(zipped.files);
    } else {
      localizationBundle = Object.entries(localizationBundle);
    }

    return localizationBundle;
  }
};
