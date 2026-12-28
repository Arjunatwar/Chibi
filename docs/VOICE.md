# Chibi 1.2 voice guide

In Settings, enable listening, choose the microphone and grant Windows microphone access. Install Windows English speech recognition if it is missing. You can change the microphone and voice under Character and speech. Once Chibi is running, say **Hey Chibi**. Wait for her wave, then speak within nine seconds. You can also put the name and command in a single sentence.

| Say this after the wake word | What happens |
| --- | --- |
| Voice on / voice off | Switch local Windows spoken replies on or off. Listening is a separate control. |
| Start conversation / end conversation | Allow follow-up turns for about 30 seconds after each reply, or return to wake-only mode. |
| Start Gemini Live / end Gemini Live | Confirm to start streaming microphone audio to Google. End it to stop streaming. Desktop commands still use Chibi's wake word. |
| Stop listening | Confirm to release the microphone. Enable it again in Settings. |
| Switch to Mochi / switch to classic | Use the strawberry bunny character or the original artwork. |
| Dance to any music / stop dancing | Follow sound playing on your PC. When automatic detection mistakes music for video, the manual command overrides it. |
| Read a book / sit on the taskbar / stand up / spin | Change pose. |
| Open Calculator / open Firefox / open Downloads | Use Windows app and folder launchers. |
| Open Chrome and search for GPU drivers | Start a browser search. |
| Open Notepad and write a summary of this conversation | Confirm to request a Gemini summary of recent companion turns, save a new text file under Workspace Notes and open it in Notepad. |
| Organize my Downloads | Preview a file count. Confirm to move files by type. The plan expires if the file list changes. |
| Open settings / open workspace / open agents / open browser | Bring the appropriate window forward. |
| Open computer control / allow screen capture | Select a monitor or window. Explicit permission is required for capture. |
| Describe my screen / ask about my screen where is export | Send one frame of the selected view to Gemini. Check for private information before using this. |
| Pause screen sharing / disable screen capture | Pause or revoke access. |
| Show overlay / highlight Export / hide overlay | Point out a matching screen label if available. |
| Open canvas / add a note picnic ideas / save canvas | Open the board and work with notes. Use the canvas for precise placement. |
| Open image studio / open video studio / open 3D studio | Open the corresponding studio. |
| Generate an image of a paper garden / generate a 3D model of a bench | Review the prompt and confirm generation. Google account limits and billing can apply. |
| Check video status / play latest video / download latest video | Inspect and use completed jobs. |
| Open models / refresh models / use model Gemini 3.1 Flash Lite | Inspect and select Gemini models. |
| Remember that I like teal / search memories for teal | Save or search a workspace memory. |
| Research five laptops under 80000 INR and create a spreadsheet | Confirm to run a Gemini search and table task. Inspect the source list in Agents. Say “download latest spreadsheet” when it finishes. |
| Weather in Delhi | Request weather for a named city. |
| Enable location / disable location | Confirm to enable approximate IP location. Disable to clear the cached city and coordinates. |
| Cancel | Interrupt an action or leave a checkout. |
| Emergency stop / resume control | Halt tracked work and pause capture, or allow control again. Esc also stops active work. Stopping does not undo an action already accepted by Windows or a site. |

## Movie tickets and shopping

1. Say “Chibi, book movie tickets”. Give the city or say “use my location” if you enabled it. Choose BookMyShow, District or PVR. Name the film, date, showtime and seat count. Confirm your actual selection on the site. Chibi can try to find a matching city and fill a search field.
2. For shopping, say “Chibi, shop for headphones”. Choose Amazon India, Amazon dot com or Flipkart. You can also say “Chibi, add headphones to my cart on Amazon”. Inspect the results in the dedicated browser. Say “choose product one” or open a product directly. Check the item, quantity, seller and price before saying “add to cart” and then “confirm cart”.
3. To follow a visible link or button, say “choose” and the exact label. Say “confirm selection” after reviewing it. Complex seating charts, pop-ups, variants, login and some checkout steps can require manual interaction.
4. At checkout, review the complete order. Say “pay now”. Chibi looks for one supported payment control and one total, and asks for “confirm payment”. Approval lasts 22 seconds and can be used once. Changes to visible page content, title, URL or total invalidate approval. If she cannot verify the page, finish on the merchant site. The merchant receipt determines whether the transaction succeeded.

Use the same input channel for a request and its confirmation. Wait until spoken prompts finish before confirming. Include “Chibi” again when music is playing or the follow-up window has expired. Anyone within microphone range could say a confirmation. Chibi does not authenticate voices. Keep passwords, OTPs, PINs and card details in the bank or merchant interface. Do not speak them. Closing a conversation does not sign out of the separate shopping browser.

## Privacy and troubleshooting

* The local Windows recognizer checks the wake phrase. Recognized free-form requests may go to Gemini for transcription and answers. An active follow-up window accepts speech without the name. Live mode streams continuously while connected. Spoken replies use Windows voices and the default Windows output. Live output selection depends on WebView2 support.
* Use Settings to store a Gemini key. No other model provider or custom AI endpoint is needed. If quota runs out, fixed commands such as opening apps still work.
* Location uses ipwho.is and weather uses Open-Meteo. IP location is approximate, especially through a VPN. Check the city before booking. A named city works with location off.
* If a site uses a custom control, does not expose an unambiguous price, or redirects to an unsupported domain, use its own interface. Chibi cannot guarantee availability, booking or payment.
* To reopen the workspace without voice, use the Chibi tray menu. Re-enable listening in Settings after “stop listening”.
