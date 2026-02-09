/**
 * Abstract base class defining the interface for game data sources.
 * All data source implementations must extend this class and implement its methods.
 */
module.exports = class BaseDataSource {
  constructor(options = {}) {
    if (this.constructor === BaseDataSource) {
      throw new Error('BaseDataSource is an abstract class and cannot be instantiated directly');
    }
    this.updateInterval = options.updateInterval || 5; // in minutes
  }

  /**
   * Fetch metadata about available game data versions.
   * @returns {Promise<Object>} Raw metadata from the data source
   * @abstract
   */
  async fetchMetadata() {
    throw new Error('fetchMetadata() must be implemented by subclass');
  }

  /**
   * Fetch game data for a specific version.
   * @param {string} versionString - The version of game data to fetch
   * @returns {Promise<Object>} Game data object containing equipment, units, skills, etc.
   * @abstract
   */
  async fetchGameData(versionString) {
    throw new Error('fetchGameData() must be implemented by subclass');
  }

  /**
   * Fetch localization bundle for a specific version.
   * @param {string} versionString - The version of localization data to fetch
   * @returns {Promise<Object>} Localization bundle containing language files
   * @abstract
   */
  async fetchLocalizationBundle(versionString) {
    throw new Error('fetchLocalizationBundle() must be implemented by subclass');
  }

  /**
   * Normalize raw metadata from the data source into a standard format.
   * @param {Object} rawMetadata - Raw metadata from fetchMetadata()
   * @returns {Object} Normalized metadata with latestGamedataVersion and latestLocalizationBundleVersion
   * @abstract
   */
  normalizeMetadata(rawMetadata) {
    throw new Error('normalizeMetadata() must be implemented by subclass');
  }
};
