# Chibi 1.3 hands-free voice guide

Chibi works directly on the desktop. You can give a command while another app is in front. No workspace window is required. New installations start with hands-free mode off. Enable **Hands-free Gemini Live** in Settings or select **Start hands-free Gemini Live** in the tray. Once enabled, it starts again when Chibi runs. Turn on **Start Chibi with Windows** for automatic launch after sign-in.

**Gemini Live** on the companion means the microphone can send speech to Google without a wake word. Chibi detects sound locally and streams active audio segments. Nearby voices and other sounds can trigger it. An idle connection can still use account resources. Google limits, network problems and Windows sleep can interrupt it. Chibi retries with a delay and keeps Windows wake commands available when possible. Live requires an eligible Gemini key. Install English Windows speech recognition for local wake and confirmation.

**Wake word mode** stops the Live connection. Say **Hey Chibi**, wait for the wave and ask within nine seconds, or put her name and the command in one sentence. Use this mode in shared spaces. When other audio is playing, start commands with “Chibi”. The local recognizer handles confirmations separately. Wait until the prompt has finished before speaking.

| Say this | What happens |
| --- | --- |
| Start Gemini Live / wake word mode | Confirm to enable hands-free Live, or return to local wake detection. |
| Voice on / voice off | Turn spoken answers on or off. Muting replies leaves the microphone enabled. |
| Stop listening | Disconnect Live and release the microphone. Re-enable listening in Settings. |
| Start conversation / end conversation | In local mode, allow 30-second follow-ups, or return to wake mode. |
| Move to the center then wave / get bigger / move to the other monitor | Move or resize the companion. |
| Stay here / start roaming / climb down | Control autonomous movement. |
| Switch to Mochi / switch to classic | Switch characters. |
| Dance to any music / stop dancing | Follow the beat of PC playback or stop. |
| Read a book / sit on the taskbar / stand up / spin | Change pose. |
| Open Calculator then open Notepad | Check for the requested windows in sequence. Give risky controls as separate commands. |
| Open Chrome and search for GPU drivers | Start a web search. |
| Open Notepad and write a summary of this conversation | Confirm to summarize recent turns, save a new note and open it. |
| Organize my Downloads | Review a count and confirm to move files by type. |
| Allow screen capture / use monitor two / select the Notepad window | Grant permission, then select a target. Changing the target requires confirmation. |
| Describe my screen / ask about my screen where is export | Send a frame to Gemini for this question. Review the screen for sensitive data first. |
| Take a screenshot / pause screen sharing / disable screen capture | Save a frame locally, pause, or revoke permission. |
| Show overlay / highlight Export / hide overlay | Point out an available matching label. |
| Add a note picnic ideas / read my notes / connect nodes / export canvas | Work on a saved Voice notes board. |
| Remember that I like teal / search memories for teal | Save or search global memory. |
| Generate an image of a paper garden / make a video of clouds / create a 3D model of a bench | Confirm the prompt to start a Gemini job. Account eligibility, fees and limits apply. |
| Check video status / play latest video / download latest image | Check a job or retrieve an output. |
| Browse example dot org / summarize example.org | Read a public page and save the summary and extracted text. |
| Research five laptops under 80000 INR and create a spreadsheet | Confirm to start research. Successful sourced results produce CSV and text files. Verify the sources before relying on the report. |
| Task status / open latest result / download latest spreadsheet | Check a background job or open a saved result. |
| Refresh models / use model Gemini 3.1 Flash Lite | Discover or select a Gemini text model. Live uses its own Gemini audio session. |
| Weather in Delhi / enable location / disable location | Request a named city, confirm approximate IP location, or clear the local cache. |
| Cancel task / cancel | Interrupt tracked work or leave checkout. |
| Emergency stop / resume control | Stop Live and tracked actions, or resume local computer control. Press Esc to stop active work. Already accepted actions and remote jobs may continue. |

Generated files, web summaries, exported notes, screenshots and spreadsheets go into **Downloads → Chibi**. Chibi announces completion. Explicit Notepad notes are stored under the app's Workspace Notes folder. Saved work remains accessible through Settings. Tasks run while Chibi is open. Closing Chibi can interrupt a running job or a local file export.

## Movie tickets and shopping

1. Say “Chibi, book movie tickets”. Chibi exits Live for checkout. Speak the next answer locally after each prompt. Restart Live explicitly when finished. Give the city or say “use my location” if you enabled it. Choose BookMyShow, District or PVR. Name the film, date, showtime and seat count. Confirm your actual selection on the site. Chibi can try to find a matching city and fill a search field.
2. For shopping, say “Chibi, shop for headphones”. Choose Amazon India, Amazon dot com or Flipkart. You can also say “Chibi, add headphones to my cart on Amazon”. Inspect the results in the dedicated browser. Say “choose product one” or open a product directly. Check the item, quantity, seller and price before saying “add to cart” and then “confirm cart”.
3. To follow a visible link or button, say “choose” and the exact label. Say “confirm selection” after reviewing it. Complex seating charts, pop-ups, variants, login and some checkout steps can require manual interaction.
4. At checkout, review the complete order. Say “pay now”. Chibi looks for one supported payment control and one total, and asks for “confirm payment”. Approval lasts 22 seconds and can be used once. Changes to visible page content, title, URL or total invalidate approval. If she cannot verify the page, finish on the merchant site. The merchant receipt determines whether the transaction succeeded.

Use the same input channel for a request and its confirmation. Wait until spoken prompts finish before confirming. Include “Chibi” again when music is playing or the follow-up window has expired. Anyone within microphone range could say a confirmation. Chibi does not authenticate voices. Keep passwords, OTPs, PINs and card details in the bank or merchant interface. Do not speak them. Closing a conversation does not sign out of the separate shopping browser.

## Privacy and troubleshooting

* Windows voices handle local prompts and replies. Gemini Live provides streamed spoken responses. Live output selection depends on WebView2 support. Disable fullscreen auto-pause if you need voice while another app is fullscreen.
* Use Settings to store a Gemini key. No other model provider or custom AI endpoint is needed. If quota runs out, fixed commands such as opening apps still work.
* Location uses ipwho.is and weather uses Open-Meteo. IP location is approximate, especially through a VPN. Check the city before booking. A named city works with location off.
* If a site uses a custom control, does not expose an unambiguous price, or redirects to an unsupported domain, use its own interface. Chibi cannot guarantee availability, booking or payment.
* Use the tray to start Live or switch to wake word mode. Use Saved work in Settings for optional visual review. Re-enable listening in Settings after “stop listening”.
