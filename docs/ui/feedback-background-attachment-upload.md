# Feed-up window on the backstage of feedback attachments

## Background

Feedback is submitted by creating worksheets before uploading the intercept and diagnostic logs. The export and upload of diagnostic logs may take longer and if they remain in the submission window, the user may be blocked in the bullet window for long periods of time.

## Behaviour

- The feedback window is kept open during the creation phase of the worksheet after the user clicks on " Submission of feedback ".
- The request for a worksheet must be created with a limited time limit to avoid the submission of a " connection to the feedback service ", when the feedback service or network link is hanging.
- The "cancellation" of the creation phase of the worksheet must be really cancelled: UI created the operation id by the feedback service notifying host processes to interrupt the current creation request and to stop subsequent interceptions and log uploading.
- When the sheet is created successfully, the screenshot and log attachments are uploaded backstage and the feedback window is automatically closed.
- The "Issues" of the top help menu and other new feedback portals always open a new submission form and do not automatically bind any existing back-office submissions; Users do not need to wait for the last feedback attachment to be uploaded.
- Backstage submit task by `jobId` Independent presence. Multiple tasks are not yet finished, and the bottom right corner of the window presents a separate status card for each task, rather than just the last one.
- When clicking on an unfinished task card, the feedback window binds only the card `jobId`, displaying the corresponding progress and restoring the original problem description, contact details, cut-off charts, log switches and worksheet classifications at the time of submission; The mission continued in the backstage after the closure. New feedback portals are two different actions: "Open specified backstage tasks".
- Back-office tasks save instant user form snapshots. Problem description must be in the original language entered by the user, not from the back end of the diagnostic information that has been encoded into models, types, etc. `ticketInput.description` Reversed.
- If the user does not add a screenshot and closes the log for uploading, and there is no attachment phase backstage, the jump after the original submission is completed is retained.
- Closing the window does not cancel the uploading of a job in the background after the creation of the worksheet, and the existing uploading status alert continues to be responsible for displaying upload progress, pauses and errors; If the closure occurs before the worksheet is created successfully, the creation request should be cancelled.
- If the sheet fails to be created, the window is not automatically closed and the original error is displayed, the user can change the contents and try again.
- If attachments fail to upload, do not re-eject the submission window and follow the current backstage job error and hint logic.
- If the user voluntarily cancels the creation of the worksheet, submits a duplicate status and displays the "referendance has been cancelled" and does not create an attachment for uploading the task; The old submission job is not restored even if the backend returns later with the creation success.

## Status and Cross Borders

```text
Create a new feedback portal
    |
    v
[New submission form, submissionJobId = null]
    |
    | The work order is created successfully and the attachment continues to be uploaded.
    v
[Background task job-A + form snapshot A] ----\
                                  +--> Card list in the lower right corner --> Click A --> [Progress pop-up window + form snapshot A]
[Background task job-B + form snapshot B] ----/ \-> Click B --> [Progress pop-up window + form snapshot B]

Click "Problem Report" again -----------------------> [New submission form, submissionJobId = null]
```

- `openSubmit(draft)` Only "New Feedback" must be emptied `submissionJobId`.
- `openSubmissionJob(jobId)` Only the expression "read a background submission" should not be degraded to "take the last active task".
- `FeedbackSubmissionJob.formDraft` An instant snapshot of each mission that is independent, read-only; Hit the window. `jobId` Restore this snapshot without reading other tasks or the current status of the new form.
- Backstage card list subscriptions to global job description; The list is not shared between tasks `submitting`, progress or cancellation status.
- This function is the application of a level-based feedback capability, does not introduce workspace status and does not change desktop `continuous` Or remote control of the phone. `replayable` The news link.

## Non-target

- Do not modify the feedback backend HTTP Agreements, annex upload protocols, screenshot selection and log packing rules.
- Do not change the behaviour of the "My Feedback" list and worksheet details.
