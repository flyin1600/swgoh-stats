# swgoh-stats

A microservice version of Crinolo's stat calc which works directly with the swgoh-comlink service, and accepts data in the raw format in addition to .help's format.

swgoh-stats can fetch game data from two sources:
- **comlink** (default): Fetches data from a swgoh-comlink server
- **github**: Fetches pre-built game data packages from [swgoh-utils/gamedata](https://github.com/swgoh-utils/gamedata) releases

For further help using this tool see the [wiki](https://github.com/swgoh-utils/swgoh-stats/wiki) or you can access help documentation from a web browser at [http://localhost:3223/](http://localhost:3223/) where 3223 is the port number you have it set to.

# Environment Variables

## Common Variables

- **PORT** - the port that the service will listen to
- **DATA_SOURCE** - selects the game data source: `comlink` (default) or `github`. See "Using GitHub as Data Source" below.
- **DATA_PATH** - used to set the directory where game data assets are stored. When run as a docker container, this should be defined as a volume with an absolute path on the local host, such as `-v $(pwd)/statCalcData:/app/statCalcData`.  The default value is the `statCalcData` directory in the current working directory, which in docker is `/app`.
- **UPDATE_INTERVAL** - how often to check for game data updates, in minutes.  Defaults to 5 minutes.
- **MAX_LEVEL** - defaults to 85
- **MAX_GEAR_LEVEL** - defaults to 13
- **MAX_MOD_PIPS** - defaults to 6
- **MAX_RARITY** - defaults 7
- **MAX_RELIC** - defaults to 12 (relic 10)
- **MAX_MOD_LEVEL** - defaults to 15
- **ZIP_GAME_DATA** - creates/updates a zip of the game data during game data updtes.  Used when bundling a zip of the game data with the docker container which is used to speed up startup when no data exists.  This is not necessary to enable if not building a container to publish.  Defaults to false.

## Comlink Data Source Variables

These variables are only used when `DATA_SOURCE=comlink` (the default):

- **ACCESS_KEY** - the access key to use for signing messages to the swgoh-comlink service. Defaults to "" which disables HMAC signing.
- **SECRET_KEY** - the secret key to use for signing messages to the swgoh-comlink service. Defaults to "" which disables HMAC signing.
- **CLIENT_URL** - the url of the swgoh-comlink service to use for building the game data
- **USE_SEGMENTS** - Fetches the game data using segments parameter. Fetching in segments may be less memory intensive, but may take longer.  Defaults to false.
- **USE_UNZIP** - Fetches the localization bundle game data as either a base64 string that needs to be unzipped, or a JSON object that has already been unzipped and processed.  Fetching as JSON is more memory intensive for the client.  Defaults to false (client does not request bundle as unzipped files in a json object).

# Using GitHub as Data Source

Instead of running your own swgoh-comlink server, you can configure swgoh-stats to fetch game data directly from GitHub releases. This is useful for simpler deployments where you don't need the full comlink API.

The [swgoh-utils/gamedata](https://github.com/swgoh-utils/gamedata) repository publishes pre-built game data packages as release assets (`statCalcData.zip`), which contain the same data structure that comlink returns.

## Benefits

- **No comlink dependency**: Run swgoh-stats standalone without managing a comlink server
- **Automatic updates**: Receives updated game data when new releases are published
- **Simpler deployment**: Fewer services to configure and maintain

## Configuration

Set the `DATA_SOURCE` environment variable to `github`:

```bash
DATA_SOURCE=github
```

## Example with Docker

```bash
docker run --rm -it -p 3223:3223 \
  -e DATA_SOURCE=github \
  -e UPDATE_INTERVAL=60 \
  -v $(pwd)/statCalcData:/app/statCalcData \
  swgoh-stats
```

## Example .env file for GitHub mode

```
NODE_ENV=production
PORT=3223
DATA_SOURCE=github
UPDATE_INTERVAL=60
```

## Rate Limits

GitHub API has rate limits (60 requests/hour for unauthenticated requests). The default `UPDATE_INTERVAL` of 5 minutes (12 checks/hour) stays well under this limit.

# building with docker
docker build -t swgoh-stats .

# running with docker

docker run --rm -it -p 3223:3223 --env-file .env swgoh-stats

# sample .env file

```
NODE_ENV=production
PORT=3223
CLIENT_URL=http://swgoh-comlink:3000
```

# example script for updating from github docker repository

This script assumes that you set up a docker network ahead of time for swgoh-stats and swgoh-comlink to communicate on, with a command like `docker network create swgoh-comlink`.  If you do not create a network for the containers to talk to each other, you will likely need to use the public IP of your docker host (the IP reported for eth0 in `ifconfig`) and ensure that any OS level firewall like `ufw` will permit the traffic.

```sh
docker pull ghcr.io/swgoh-utils/swgoh-stats:latest
docker stop swgoh-stats
docker rm swgoh-stats
docker run --name=swgoh-stats \
  -d \
  --restart always \
  --network swgoh-comlink \
  --env-file .env-swgoh-stats \
  -p 3223:3223 \
  -u $(id -u):$(id -g) \
  -v $(pwd)/statCalcData:/app/statCalcData \
  ghcr.io/swgoh-utils/swgoh-stats:latest
```
