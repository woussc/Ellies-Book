# TabCheck on TestFlight

The [TabCheck iOS TestFlight workflow](https://github.com/woussc/Ellies-Book/actions/workflows/testflight.yml) runs only when manually dispatched. It builds the Capacitor app on a macOS runner, archives the app with its widget and Share extension, and exports and uploads the signed build to App Store Connect. It does not submit the app for App Review or release it.

## One-time setup

1. In Apple Developer, register the explicit IDs `com.woussc.elliesbook`, `com.woussc.elliesbook.widgets`, and `com.woussc.elliesbook.share`. Enable App Groups for all three and assign `group.com.woussc.elliesbook.shared` to each.
2. Create the iOS app record for `com.woussc.elliesbook` in App Store Connect, an Apple Distribution certificate with its private key, and one **App Store Connect** distribution provisioning profile per ID using that certificate. Export the certificate and private key together as a password-protected `.p12`.
3. In App Store Connect → Users and Access → Integrations, create a **team** API key with upload permission (the Developer role can upload builds). Download its `.p8` and record the Key ID and Issuer ID.
4. In GitHub, create the [`testflight` environment](https://github.com/woussc/Ellies-Book/settings/environments), restrict deployment branches there as appropriate, and add these **nine environment secrets**. For file values, run `base64 < "path/to/file" | tr -d '\n'` on a trusted machine; paste directly into the corresponding secret, not into Git, a ticket, or a log.

| Secret | Value |
| --- | --- |
| `APPLE_TEAM_ID` | Apple Developer membership Team ID, not the App Store Connect Issuer ID |
| `ASC_KEY_ID` | App Store Connect team API Key ID |
| `ASC_ISSUER_ID` | App Store Connect API Issuer ID |
| `ASC_PRIVATE_KEY_BASE64` | Base64-encoded App Store Connect `.p8` private key |
| `IOS_DISTRIBUTION_CERT_BASE64` | Base64-encoded Apple Distribution `.p12` containing the private key |
| `IOS_DISTRIBUTION_CERT_PASSWORD` | Password used to export the `.p12` |
| `IOS_APP_PROFILE_BASE64` | Base64-encoded App Store distribution profile for `com.woussc.elliesbook` |
| `IOS_WIDGET_PROFILE_BASE64` | Base64-encoded App Store distribution profile for `com.woussc.elliesbook.widgets` |
| `IOS_SHARE_PROFILE_BASE64` | Base64-encoded App Store distribution profile for `com.woussc.elliesbook.share` |

## Upload and install

Once the workflow is on the default branch, choose **Run workflow**, select the approved ref, and enter a build number higher than the last one uploaded for the current app version. The same number is assigned to the app, widget, and Share extension. The runner installs the signing files only for this job and corrects the Swift package deployment minimum to iOS 15.4 after Capacitor sync.

When Apple finishes processing, open **App Store Connect → TabCheck → TestFlight**, complete any required export-compliance prompt, and add the build to Shuai’s internal testing group. Accept the invitation and install through the TestFlight app on his physical iPhone.

## Physical iPhone acceptance

Use a disposable book with a category, a bill, and a connected provider. Record the app version/build, iPhone/iOS version, pass or blocker for each row, and redacted screenshot or recording links. Do not capture provider credentials or private financial records.

| Journey | What to check |
| --- | --- |
| Quick Add | From Board, open Add a spend, enter an amount, and save Paid without touching the stage picker (two action taps plus keypad). Also save Planned and Committed; verify each label in Entries and that Undo works without covering controls. |
| Receipt | Take a real receipt photo, check the extracted total against the receipt, and confirm category and stage did not change. Verify it remains a draft until approved. |
| Agent draft | Request a planned spend using a connected provider. Confirm the draft appears in To check and the ledger is unchanged until approval; approve the visible draft and check the correct entry. Today AI can only propose. The owner has decided AI may later change paid spends and budgets with human approval, logged. |
| Pay part | Pay less than the amount on an unpaid bill. Check the Paid amount, remaining commitment, and that the original commitment is not counted twice. |
| Provenance | Open the approved agent-created record. Check source provider, model, visible approval, and the link to its evidence/history. |
| Connect | Add a provider on the device, verify it can draft using its configured model, then confirm the provider remains configured on reopen and the key is not displayed in the UI or evidence. |

**Pass bar:** Shuai finishes all six journeys by hand on his iPhone using the signed TestFlight build, with **zero blocking issues**. CI, simulator, and web checks do not count as this sign-off.
