const https = require('https');
const JSZip = require('jszip');
const BaseDataSource = require('./BaseDataSource');

const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_REPO = 'swgoh-utils/gamedata';
const MAX_RETRIES = 3;
const INITIAL_RETRY_DELAY = 1000; // 1 second

/**
 * Data source implementation that fetches pre-built game data packages
 * from the swgoh-utils/gamedata GitHub repository releases.
 */
module.exports = class GitHubDataSource extends BaseDataSource {
  constructor(options = {}) {
    super(options);
    this._cachedZip = null; // Cache the downloaded zip to avoid repeated downloads
    this._cachedReleaseTag = null;
  }

  /**
   * Fetch the latest release information from GitHub.
   * @param {number} attempt - Current retry attempt number
   * @returns {Promise<Object>} Release metadata from GitHub API
   */
  async _fetchLatestRelease(attempt = 1) {
    return new Promise((resolve, reject) => {
      const options = {
        hostname: 'api.github.com',
        path: `/repos/${GITHUB_REPO}/releases/latest`,
        method: 'GET',
        headers: {
          'User-Agent': 'swgoh-stats',
          'Accept': 'application/vnd.github.v3+json'
        }
      };

      const req = https.request(options, (res) => {
        let data = '';

        res.on('data', (chunk) => {
          data += chunk;
        });

        res.on('end', () => {
          if (res.statusCode === 200) {
            try {
              const release = JSON.parse(data);
              resolve(release);
            } catch (error) {
              reject(new Error(`Failed to parse GitHub API response: ${error.message}`));
            }
          } else if (res.statusCode === 403) {
            // Rate limit handling
            const resetTime = res.headers['x-ratelimit-reset'];
            const resetDate = resetTime ? new Date(resetTime * 1000) : null;
            reject(new Error(
              `GitHub API rate limit exceeded. ` +
              (resetDate ? `Resets at ${resetDate.toISOString()}` : 'Try again later.')
            ));
          } else {
            reject(new Error(`GitHub API returned status ${res.statusCode}: ${data}`));
          }
        });
      });

      req.on('error', async (error) => {
        if (attempt < MAX_RETRIES) {
          const delay = INITIAL_RETRY_DELAY * Math.pow(2, attempt - 1);
          console.log(`GitHub API request failed (attempt ${attempt}/${MAX_RETRIES}), retrying in ${delay}ms...`);
          await new Promise(resolve => setTimeout(resolve, delay));
          try {
            const result = await this._fetchLatestRelease(attempt + 1);
            resolve(result);
          } catch (retryError) {
            reject(retryError);
          }
        } else {
          reject(new Error(`Failed to fetch GitHub release after ${MAX_RETRIES} attempts: ${error.message}`));
        }
      });

      req.end();
    });
  }

  /**
   * Download a file from a URL with redirect handling.
   * @param {string} url - The URL to download from
   * @param {number} attempt - Current retry attempt number
   * @returns {Promise<Buffer>} The downloaded file as a buffer
   */
  async _downloadAsset(url, attempt = 1) {
    return new Promise((resolve, reject) => {
      const req = https.get(url, {
        headers: {
          'User-Agent': 'swgoh-stats',
          'Accept': 'application/octet-stream'
        }
      }, (res) => {
        // Handle redirects
        if (res.statusCode === 302 || res.statusCode === 301) {
          this._downloadAsset(res.headers.location, attempt)
            .then(resolve)
            .catch(reject);
          return;
        }

        if (res.statusCode !== 200) {
          reject(new Error(`Failed to download asset: HTTP ${res.statusCode}`));
          return;
        }

        const chunks = [];
        res.on('data', (chunk) => {
          chunks.push(chunk);
        });

        res.on('end', () => {
          const buffer = Buffer.concat(chunks);
          resolve(buffer);
        });
      });

      req.on('error', async (error) => {
        if (attempt < MAX_RETRIES) {
          const delay = INITIAL_RETRY_DELAY * Math.pow(2, attempt - 1);
          console.log(`Asset download failed (attempt ${attempt}/${MAX_RETRIES}), retrying in ${delay}ms...`);
          await new Promise(resolve => setTimeout(resolve, delay));
          try {
            const result = await this._downloadAsset(url, attempt + 1);
            resolve(result);
          } catch (retryError) {
            reject(retryError);
          }
        } else {
          reject(new Error(`Failed to download asset after ${MAX_RETRIES} attempts: ${error.message}`));
        }
      });
    });
  }

  /**
   * Download and cache the statCalcData.zip from the latest GitHub release.
   * @returns {Promise<JSZip>} The loaded JSZip object
   */
  async _fetchAndCacheZip() {
    try {
      console.log('Fetching latest game data release from GitHub...');
      const release = await this._fetchLatestRelease();

      // Check if we already have this version cached
      if (this._cachedZip && this._cachedReleaseTag === release.tag_name) {
        console.log(`Using cached game data for release ${release.tag_name}`);
        return this._cachedZip;
      }

      // Find the statCalcData.zip asset
      const zipAsset = release.assets.find(asset => asset.name === 'statCalcData.zip');
      if (!zipAsset) {
        throw new Error('statCalcData.zip not found in GitHub release assets');
      }

      console.log(`Downloading statCalcData.zip from release ${release.tag_name} (${(zipAsset.size / 1024).toFixed(2)} KB)...`);
      const zipBuffer = await this._downloadAsset(zipAsset.browser_download_url);

      console.log('Loading zip file...');
      const zip = await JSZip.loadAsync(zipBuffer);

      // Cache the zip and release tag
      this._cachedZip = zip;
      this._cachedReleaseTag = release.tag_name;

      console.log(`Successfully loaded game data from GitHub release ${release.tag_name}`);
      return zip;
    } catch (error) {
      throw new Error(`Failed to fetch game data from GitHub: ${error.message}`);
    }
  }

  /**
   * Fetch metadata from GitHub release.
   * Reads the dataVersion.json file from the zip to get version information.
   * @returns {Promise<Object>} Metadata object
   */
  async fetchMetadata() {
    try {
      const zip = await this._fetchAndCacheZip();

      // Extract dataVersion.json to get version information
      if (!zip.files['dataVersion.json']) {
        throw new Error('dataVersion.json not found in statCalcData.zip');
      }

      const dataVersionContent = await zip.files['dataVersion.json'].async('text');
      const dataVersion = JSON.parse(dataVersionContent);

      return {
        game: dataVersion.game,
        language: dataVersion.language,
        languages: dataVersion.languages
      };
    } catch (error) {
      throw new Error(`Unable to fetch GitHub metadata: ${error.message}`);
    }
  }

  /**
   * Normalize GitHub metadata into standard format.
   * @param {Object} rawMetadata - Metadata from GitHub (dataVersion.json)
   * @returns {Object} Normalized metadata
   */
  normalizeMetadata(rawMetadata) {
    return {
      latestGamedataVersion: rawMetadata.game,
      latestLocalizationBundleVersion: rawMetadata.language
    };
  }

  /**
   * Fetch game data from GitHub release.
   * Extracts gameData.json from the cached zip file.
   * @param {string} versionString - The version of game data to fetch (ignored, uses latest)
   * @returns {Promise<Object>} Game data object
   */
  async fetchGameData(versionString) {
    try {
      const zip = await this._fetchAndCacheZip();

      if (!zip.files['gameData.json']) {
        throw new Error('gameData.json not found in statCalcData.zip');
      }

      console.log('Extracting gameData.json from zip...');
      const gameDataContent = await zip.files['gameData.json'].async('text');
      const gameData = JSON.parse(gameDataContent);

      return gameData;
    } catch (error) {
      throw new Error(`Failed to fetch game data from GitHub: ${error.message}`);
    }
  }

  /**
   * Fetch localization bundle from GitHub release.
   * Extracts all language .json files from the cached zip.
   * @param {string} versionString - The version of localization data to fetch (ignored, uses latest)
   * @returns {Promise<Array>} Array of [filename, content] pairs for language files
   */
  async fetchLocalizationBundle(versionString) {
    try {
      const zip = await this._fetchAndCacheZip();

      const skipFiles = ['gameData.json', 'dataVersion.json', 'statEnum.json'];
      const localizationFiles = [];

      // Extract all language files (everything except the skip files)
      for (const [relativePath, zipEntry] of Object.entries(zip.files)) {
        if (skipFiles.includes(relativePath) || zipEntry.dir) {
          continue;
        }

        console.log(`Extracting ${relativePath} from zip...`);
        const content = await zipEntry.async('text');
        localizationFiles.push([relativePath, content]);
      }

      return localizationFiles;
    } catch (error) {
      throw new Error(`Failed to fetch localization bundle from GitHub: ${error.message}`);
    }
  }
};
