# Hikari motion review

Use **Settings → Motion → Conversation gestures** to preview a clip or turn it off. Each clip plays once. A clear request such as 「舉手！」 takes priority over a competing model choice. Automatic selections are spaced at least 12 seconds apart, and the same automatic gesture waits 30 seconds before repeating. Ordinary idle playback never selects these gestures.

## What changed on this model

I rendered 20 [Hanami conversions of Overte motions](https://github.com/Undi95/Hanami/blob/5cf4afaac1ad8499d0890101a7c93762bf1dc8b0/vrma/NOTICE.md) on the app's sample.vrm with Three.js, the Pixiv VRM and VRMA loaders, hair colliders and spring bones. The initial pass sampled seven poses per clip. I inspected closer front and oblique views for eight candidates, then rendered the seven selected motions at 30 fps with standing transitions. The model file is unchanged.

| Action | Source | Duration | Situation | Adjustment |
|---|---|---:|---|---|
| Nod | nod-2 | 1.97 s | Agreement | Retained 92% of the head rotation for a small chin dip |
| Curious tilt | nod-4 | 2.40 s | A surprising detail | Reduced the sideways swing to 74% to calm the hair |
| Shake head | shake | 3.07 s | Disagreeing | Kept the double sweep at 82%. The first trial with angry-2 read as a tilt |
| Look down | sad | 2.90 s | Apology or disappointment | Reduced to 69% so the cap brim leaves the eyes visible |
| Glance aside | think | 2.87 s | Searching for something | Reduced to 78% and removed the step |
| Raise hand | raise-hand | 2.80 s | Volunteering | Blended out the long hold from a 9.97 s clip. Kept 25% of wrist rotation to show the palm beside the cap |
| Neck stretch | relaxed | 4.70 s | Taking a break | Reduced head rotation to 72% and retained the slow return |

The fit retains the standing leg pose and resting arms except for the raised arm. Torso rotations use 55% of the source motion. Each clip eases into motion over 0.30 s and out over 0.36 s. Maximum foot displacement from the first frame was 0.0 cm at the measured precision for each fitted gesture, compared with up to 5.8 cm in the selected source clips. The checks measure ankle motion, not mesh collision. Hair, sleeves and the cap were checked visually.

## Exclusions

The four happy clips were claps. On this avatar the sleeves crowded the face or the hands crossed at different heights. The fitted happy-2 trial still brought the wrists within 2.8 cm and looked misaligned from the side. The alternate hand raise held for too long beside the cap. The long look-around and fidget motions took about 18 and 14 seconds. The heel pivot moved a foot 7.1 cm. Other nod and shake variants duplicated the selected motions or looked more abrupt.

## Local model check

Nine independent prompts with the supplied persona and local oMLX Qwen4 at temperature 0.3 tested the 1.1.6 response protocol. The final run selected nod, shake, raise hand, glance and neck stretch for the matching five messages, tilted for a missing cake and a secret, and returned no gesture for a greeting and a birthday question. These samples check gesture selection. Japanese speech text occasionally included Chinese words.
