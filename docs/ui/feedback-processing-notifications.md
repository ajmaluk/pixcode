# Feedback processing progress view

## Objective

Users can view back-end processing status, official responses and time lines in my feedback. The feedback status query only occurs when the user has initiated access to the relevant page of the feedback centre, avoiding the application of a list of ongoing requests for feedback from the back office.

## Client Policy

- Apply a list of back-office feedback when the start-up and feedback centre is not open.
- When users turn on my feedback page, they will not be able to use it. `TicketsView` Draws the current list of user sheets.
- When the user selects a particular feedback, the details of the worksheet are drawn from the detailed page, showing the latest status, response, attachment and time line.
- Click on the list to refresh the button, jump to details after you have submitted your feedback, or drop the list and the current details after you have submitted the additional information successfully.
- The feedback centre will not be able to read the corner sign after the round ejection toast, desktop notice or "my feedback"; Users can see the state of the art when they enter "My Feedback".

## Click Behaviour

The feedback portal is only responsible for opening the feedback centre. Users need to view the progress of processing, enter the "My Feedback" list and select the corresponding worksheet.

## Backend compacts

Client currently relies on list interfaces `updated_at` and `status`, the detailed interface returns the event, comment and attachment. Backend just update the worksheet after the following actions `updated_at`, the next time the user opens or updates my feedback, you can see the latest processing progress:

- Administrator Switches.
- The administrator answers the user.
- Send, go online or other processing actions to be written in the single time line.

Then, if the product needs to reach again, then we'll introduce WebSocket, SSE Or the transmission of information; Do not restore client fixed-spaced rounds of inquiries.
