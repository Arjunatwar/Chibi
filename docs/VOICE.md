# Chibi 1.4 voice guide

Turn on **Voice** in Settings, from Chibi’s menu or from the system tray. Chibi reconnects when the app starts. Speak directly to her. There is no activation phrase. Say “voice off” to disconnect and release the microphone. To turn it back on, use the menu, tray or Settings, or type “voice on” in chat. Chibi cannot hear you while the microphone is off.

Voice uses Google Gemini Live. Detected speech, including nearby voices, can go to Google. Network conditions, Windows sleep, account limits and billing affect availability. Chibi retries connections. Install Windows English speech support for local confirmation and fixed offline commands. Extra noise or music may require confirmation. Pause other audio and wait for the prompt to finish before confirming.

## Let Chibi work in an app

1. In Settings turn on **Share active window** and **Computer control**. These are separate choices. The first sends snapshots of the foreground window to Google during Voice. The second lets Chibi act on requests in a supported window.
2. Bring the app forward. Say “Use my computer to find the word tulips in this document” or “In this window, click Search and type tulips”. You can also say “Switch to Chrome, then find tulips on this page”. Chibi checks the active app before starting, inspects the window, chooses a step and checks the result before continuing. She can hover, scroll, click supported named controls, navigate and type text from your request.
3. Keep the window in front. Say “cancel task” to interrupt the job, “stop sharing my screen” to end sharing, or “voice off” to disconnect. Press **Esc** for an emergency stop. Turn Voice back on from the menu and re-enable sharing and computer control if needed.

**Voice · Screen** means sharing is active. The stream sends periodic snapshots, skips duplicates for up to 30 seconds and refreshes during activity. **Screen paused** means a usable frame is unavailable. Chibi checks for protected apps, password fields and sign-in windows, but cannot recognize all sensitive content. Stop sharing before opening private material. Previously transmitted data cannot be recalled. Live snapshots are kept in memory. An explicit request to save a screenshot creates a file in Downloads.

For a Chrome web search, keep Chrome in front and leave the mouse and keyboard free. Chibi checks that the search field belongs to the Google tab it opened. If Google asks for consent, redirects to a challenge, or obscures the field, finish the prompt yourself. The search sends the words to Google. It does not follow product links or add items to your cart.

Chibi limits each computer task to one window, nine input steps and about 100 seconds. The foreground window, bounds, focus and control labels must still match at input time. Protected applications, missing accessibility labels, overlapping windows, custom app controls and unexpected changes can stop a task. Use the dedicated commands for file operations, messages and purchases. Check the result in the app. Voice recognition and visual verification can make mistakes.

| Say this | What happens |
| --- | --- |
| Open Chrome and search for wireless headphones | In a fresh Chrome tab, click the Google search box, enter the query and verify the results. Requires Voice, window sharing and computer control. |
| Who are you? | “I'm Chibi.” |
| Start screen sharing / stop sharing my screen | Confirm to start sharing or revoke access immediately. |
| Enable computer control / turn off computer control | Confirm to enable input or stop input. |
| Stop listening / voice off | Disconnect and release the microphone. |
| Move to the center then wave / get bigger / move to the other monitor | Move or resize the companion. |
| Stay here / start roaming / climb down | Control autonomous movement. |
| Switch to Mochi / switch to classic | Switch characters. |
| Dance to any music / stop dancing | Follow the beat of PC playback or stop. |
| Read a book / sit on the taskbar / stand up / spin | Change pose. |
| Open Calculator then open Notepad | Check for the requested windows in sequence. Give risky controls as separate commands. |
| Open Chrome and search for GPU drivers | Start a web search. |
| Open Notepad and write a summary of this conversation | Confirm to summarize recent turns, save a new note and open it. |
| Organize my Downloads | Review a count and confirm to move files by type. |
| Select the Notepad window / use default screen | With sharing on, confirm to narrow sharing to a window while it is in front, or return to the active window. |
| Describe my screen / ask about my screen where is export | Send a fresh snapshot for this question. |
| Take a screenshot / pause screen sharing | Save the active window locally or pause sharing. |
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
| Emergency stop | Stop Voice, sharing and tracked actions. Press Esc to stop active work. Already accepted actions and remote jobs may continue. |

Generated files, web summaries, exported notes, screenshots and spreadsheets go into **Downloads → Chibi**. Chibi announces completion. Explicit Notepad notes are stored under the app's Workspace Notes folder. Saved work remains accessible through Settings. Tasks run while Chibi is open. Closing Chibi can interrupt a running job or a local file export.

## Movie tickets and shopping

1. Say “book movie tickets”. Chibi pauses Live for checkout. Speak the next answer locally after each prompt. Following a payment request, turn Voice back on when verification is complete. Give the city or say “use my location” if you enabled it. Choose BookMyShow, District or PVR. Name the film, date, showtime and seat count. Confirm your actual selection on the site. Chibi can try to find a matching city and fill a search field.
2. For shopping, say “shop for headphones”. Choose Amazon India, Amazon dot com or Flipkart. You can also say “add headphones to my cart on Amazon”. Inspect the results in the dedicated browser. Say “choose product one” or open a product directly. Check the item, quantity, seller and price before saying “add to cart” and then “confirm cart”.
3. To follow a visible link or button, say “choose” and the exact label. Say “confirm selection” after reviewing it. Complex seating charts, pop-ups, variants, login and some checkout steps can require manual interaction.
4. At checkout, review the complete order. Say “pay now”. Chibi looks for one supported payment control and one total, and asks for “confirm payment”. Approval lasts 22 seconds and can be used once. Changes to visible page content, title, URL or total invalidate approval. If she cannot verify the page, finish on the merchant site. The merchant receipt determines whether the transaction succeeded.

Use the same input channel for a request and its confirmation. Wait until spoken prompts finish before confirming. Pause any music before confirming. Anyone within microphone range could say a confirmation. Chibi does not authenticate voices. Keep passwords, OTPs, PINs and card details in the bank or merchant interface. Do not speak them. Closing a conversation does not sign out of the separate shopping browser.

## Privacy and troubleshooting

* Windows voices handle local prompts and replies. Gemini Live provides streamed spoken responses. Live output selection depends on WebView2 support. Disable fullscreen auto-pause if you need voice while another app is fullscreen.
* Use Settings to store a Gemini key. No other model provider or custom AI endpoint is needed. If quota runs out, fixed commands such as opening apps still work.
* Location uses ipwho.is and weather uses Open-Meteo. IP location is approximate, especially through a VPN. Check the city before booking. A named city works with location off.
* If a site uses a custom control, does not expose an unambiguous price, or redirects to an unsupported domain, use its own interface. Chibi cannot guarantee availability, booking or payment.
* Use the tray to turn Voice on or off and stop sharing. To review saved work, open Settings → More options → Review.
