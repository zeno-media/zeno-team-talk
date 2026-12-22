# Zeno Team Talk

[![CI](https://github.com/zeno-media/zeno-team-talk/actions/workflows/ci.yml/badge.svg)](https://github.com/zeno-media/zeno-team-talk/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Built with Zeno MCP](https://img.shields.io/badge/built%20with-Zeno%20MCP-1d4ed8.svg)](https://podcast-mcp.zenomedia.com/developers/?utm_source=github&utm_medium=readme&utm_campaign=zeno-team-talk)

**A five-minute podcast about your teams.** Pick up to five teams from any mix of leagues, and two AI hosts talk you through the results, the news and what's next.

[Run it yourself](#run-it) · [Build your own on Zeno](https://podcast-mcp.zenomedia.com/developers/quickstart/?utm_source=github&utm_medium=readme&utm_campaign=zeno-team-talk)

![Four teams pinned to the wall on the Zeno Team Talk home page](docs/images/home.jpg)

- **Eight leagues:** NFL, NBA, MLB, NHL, WNBA, Premier League, La Liga and MLS.
- **Made from real results:** the script may only use the records, scores, fixtures and headlines fetched for that episode. Scores it can't match to those facts are sent back to be fixed.
- **Played on a scoreboard:** a game clock counts down, and you can jump between the four quarters.
- **In your podcast app:** a fan can turn on their own feed. The app creates the podcast and publishes each episode with the Zeno MCP.
- **Standalone:** its own Supabase project holds logins, episodes and audio.

![An episode on the scoreboard player](docs/images/episode.jpg)

## How it uses the Zeno MCP

The app is a client of the [Zeno MCP](https://podcast-mcp.zenomedia.com/developers/?utm_source=github&utm_medium=readme&utm_campaign=zeno-team-talk), the same server an AI assistant connects to. It signs in with a project key, so no person has to.

| When | MCP tools the app calls |
| --- | --- |
| A fan turns on their feed | `createPodcast`, `getRssFeed` |
| An episode is ready | `createPodcastEpisode`, `uploadPodcastEpisodeFile`, `getPodcastEpisodeUploadTask`, `publishPodcastEpisode` |
| A fan deletes an episode, or turns the feed off | `deletePodcastEpisode`, `deletePodcast` |

Publishing and deleting need a second, confirming call. The app makes it only for something the fan just chose. The whole client is one small file: [`supabase/functions/_shared/zeno.ts`](supabase/functions/_shared/zeno.ts).

### Use it from your assistant

**Claude Code:** this repo includes the MCP config ([`.mcp.json`](.mcp.json)). Open the folder in Claude Code, approve the `zeno` server, then run `/mcp` to sign in. To add it to another project:

```bash
claude mcp add --transport http --callback-port 39152 zeno https://podcast-mcp.zenomedia.com/mcp
```

Keep the `--callback-port` value: sign-in only accepts that port.

**Other assistants:** add `https://podcast-mcp.zenomedia.com/mcp` as a remote MCP server and sign in when asked.

Then open this repo in your assistant and try:

> Using the Zeno MCP, look at my podcasts, then add a page to this app that shows how many people listened to each feed.

You can start in a free sandbox project, which has usage limits. Check what your assistant is about to do before you agree to publish, delete or buy anything.

## Run it

You need Node.js 22, a new [Supabase](https://supabase.com) project, the [Supabase CLI](https://supabase.com/docs/guides/cli), an [OpenAI API key](https://platform.openai.com/api-keys) and an [ElevenLabs API key](https://elevenlabs.io/app/settings/api-keys). A [Zeno API key](https://podcast-mcp.zenomedia.com/api-key?utm_source=github&utm_medium=readme&utm_campaign=zeno-team-talk) is optional, for podcast feeds.

> **Every episode costs money.** It takes one to three OpenAI requests and about 5,000 ElevenLabs credits (one per character), so a 10,000-credit plan makes about two.

**1. Get the code.**

```bash
git clone https://github.com/zeno-media/zeno-team-talk.git
cd zeno-team-talk
npm install
```

**2. Create the database.** Use a Supabase project just for this app.

```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase db push
```

**3. Add your settings.** Copy the example file, then fill in your Supabase URL and keys, your OpenAI and ElevenLabs keys, and a random `WORKER_SECRET` (`openssl rand -hex 32`). For podcast feeds, also add a full-access Zeno key and `FEED_OWNER_EMAIL`, which is shown publicly in every feed.

```bash
cp .env.example .env.local
```

**4. Deploy the worker** and share its settings with it. Run the second command again whenever you change a key.

```bash
supabase functions deploy team-talk-worker --no-verify-jwt
npm run sync:secrets
```

**5. Start the app** at <http://localhost:3002>.

```bash
npm run dev
```

**To deploy it,** set the same variables on your host, with `NEXT_PUBLIC_SITE_URL` set to your site's address. A `netlify.toml` is included.

### Before going live

- **Set your limits.** `DAILY_EPISODES_PER_FAN` (3) and `DAILY_EPISODES_TOTAL` (50) cap what a day can cost. Deleting an episode doesn't give one back.
- **Confirm email addresses.** Sign-up creates accounts without confirming the address, which keeps the demo simple and makes the per-fan limit easy to get around. Add confirmation in `app/api/auth/signup/route.ts`.
- **Check the sports data.** It comes from ESPN's public site feeds, which are unofficial, undocumented and can change or stop at any time. ESPN turned away the worker's default client name, so requests identify themselves as `sports-podcast-app/1.0`. For a real product, use a licensed source: [`sports.ts`](supabase/functions/_shared/sports.ts) is the only file to change.

## How it fits together

```
Browser ──► Next.js ──► Supabase (logins, episodes, private audio)
               └──────► Zeno MCP (creates and deletes a fan's podcast)

Next.js / pg_cron ──► Edge Function `team-talk-worker`, one step per call
                        scouting   sports results and headlines
                        writing    OpenAI, checked against those facts
                        recording  ElevenLabs, one part at a time, joined into one MP3
                        publishing Zeno MCP, when the fan's feed is on
```

A step that is interrupted is picked up again within a few minutes. A failed episode can be retried from the step that failed, so finished work isn't paid for twice.

| Path | What |
| --- | --- |
| `supabase/migrations/` | Tables, access rules, audio storage and the every-minute job |
| `supabase/functions/team-talk-worker/` | The episode pipeline |
| `supabase/functions/_shared/` | Sports data, script, voices, MP3 joining and the Zeno MCP client |
| `app/`, `components/`, `lib/` | The Next.js app |

To change the hosts, set `VOICE_MACK` and `VOICE_JO` to other ElevenLabs voices. Their characters are in [`script.ts`](supabase/functions/_shared/script.ts).

## Good to know

Scripts and voices are made by AI and can contain mistakes. Team names belong to their owners: this project uses no logos, and isn't affiliated with any team, league or ESPN.

## See also

[Zeno Podcast to Radio](https://github.com/zeno-media/zeno-podcast-to-radio) turns a podcast feed into a 24/7 station, and [Zeno Retro Podcasts](https://github.com/zeno-media/zeno-retro-podcasts) hosts podcasts on Zeno. Each is a separate app with its own Supabase project.

## License

[MIT](LICENSE). Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report security problems [privately](SECURITY.md).
