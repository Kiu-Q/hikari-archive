# Hikari 1.1.7 motion review

I reviewed six sampled poses for each of the 24 clips shipped in 1.1.6 using the bundled VRM, with spring bones enabled. I also checked foot positions and rendered the changed movements from the front and side. These are model-specific judgments. Sampling can miss brief intersections.

| Previous clip | Decision and reason |
| --- | --- |
| idle_loop | Rebuilt as a 14-second standing loop. Quiet chest movement, smaller head and shoulder shifts and slight arm asymmetry keep the boots planted. |
| idle_look | Rebuilt as an eight-second look around. Reduced the turn through the trunk to avoid sliding. |
| idle_stretch | Replaced the stiff sideways pose with a 6.6-second overhead reach. |
| idle_vSign | Shortened the pose to 4.6 seconds and brought the hand beside the face. |
| wave_fast | Adjusted the wrist and arm path for halo clearance. |
| idle_sport | Removed. Identical animation data to the old stretch. |
| idle_shoot | Removed. Abrupt arm movement and sliding feet. |
| lay | Removed. Feet aimed at the camera with no supporting surface. |
| walk_left, walk_right | Removed. Both finish facing sideways. Desktop travel still uses idle_walk with rotation controlled by the app. |
| idle_walk, hang | Kept for travel and dragging only. |
| sit_down, idle_sit, sit_up | Kept together as a seated sequence. |
| start_1standUp, start_2turnAround | Kept as the startup sequence. |
| react_nod, react_no, react_tilt | Kept the previously fitted head gestures for acknowledgement, disagreement and curiosity. |
| react_glance, react_downcast | Kept the sideways and lowered gaze for searching and disappointment. |
| react_volunteer, react_unwind | Kept the fitted raised hand and neck stretch for volunteering and breaks. |

The new idle_pantograph takes a small step out, tilts the head and shoulders, raises both open hands beside the cap, holds, then returns. The moving boot lifts about 2.6 cm to travel about 11 cm. The VRM's arm length and cap size determine glove clearance.

Music sway peaks at 3.4 degrees. Idle changes use a longer interval of 38–68 seconds. Switching motions blends poses without time warping.

## Local render evidence

[Originals 1](../out/motion-lab/existing0.jpg) · [2](../out/motion-lab/existing1.jpg) · [3](../out/motion-lab/existing2.jpg) · [4](../out/motion-lab/existing3.jpg) · [5](../out/motion-lab/existing4.jpg)

[Front and side motion reel](../out/motion-lab/Hikari-1.1.7-preview.mp4) · [Facial presets](../out/motion-lab/expressions.jpg)

The face presets combine the existing VRM morph targets. The reference for the grumpy and startled looks was [Good Smile's licensed Hikari figure](https://www.goodsmile.com/en/product/1140357/Nendoroid%2BHikari%2BTachibana). The other blends are interpretations for conversation.
