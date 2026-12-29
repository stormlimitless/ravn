# Amazon SES setup

## IAM policy

Create an IAM user (or a role for the instance) with this policy and enter the
keys under Settings in ravn:

    {
      "Version": "2012-10-17",
      "Statement": [
        {
          "Effect": "Allow",
          "Action": [
            "ses:SendEmail",
            "ses:CreateEmailIdentity",
            "ses:GetEmailIdentity",
            "ses:DeleteEmailIdentity",
            "ses:PutEmailIdentityMailFromAttributes",
            "ses:GetAccount",
            "ses:CreateConfigurationSet",
            "ses:CreateConfigurationSetEventDestination"
          ],
          "Resource": "*"
        },
        { "Effect": "Allow", "Action": ["sns:CreateTopic", "sns:Subscribe", "sns:SetTopicAttributes"], "Resource": "*" }
      ]
    }

## Identities

Under Amazon SES in ravn, add your sending domain. ravn creates the identity
with Easy DKIM and shows three CNAME records. Add them at your DNS provider and
click "Check status" until the identity shows as verified; SES usually detects
the records within a few minutes but can take up to 72 hours.

A custom MAIL FROM domain (for example `mail.example.com`) aligns the envelope
sender with your domain for DMARC. ravn shows the MX and TXT records after you
set it.

Add a DMARC record yourself: `_dmarc.example.com TXT "v=DMARC1; p=none;
rua=mailto:dmarc@example.com"` is a safe start.

## Events

"Set up event publishing" creates a configuration set named `ravn-<slug>`, an
SNS topic with the same name, an event destination for send, delivery, bounce,
complaint, reject, open, click and rendering failure, and an HTTPS subscription
to `PUBLIC_URL/api/ses/events/...`. SNS calls that URL to confirm; ravn
confirms automatically and the status turns to confirmed. If it stays pending,
check that the URL is reachable from the internet over HTTPS.

The topic is also moved to SNS signature version 2. Version 1 signs with
SHA-1, which OpenSSL refuses on RHEL- and Fedora-family hosts running the
default crypto policy: there every notification fails signature verification
and SES events stop arriving, with no other symptom. ravn recognises that
case and writes it to the SES page's error line rather than leaving you with
a bare 403. A topic created by an older version of ravn is still on version 1
— run "Set up event publishing" again to move it.

## Sandbox

New SES accounts are in the sandbox: 200 emails per day, 1 per second, and only
to verified addresses. ravn shows this on the SES page. Request production
access in the AWS console under SES, Account dashboard.

## Deliverability warnings

Once AWS is connected, the overview shows a banner when something threatens
delivery:

- a sending identity failed verification, or none is verified yet;
- event publishing is not confirmed, so bounces and complaints go unrecorded;
- over the selected date range, more than 2% of sent mail bounced (critical
  from 5%) or more than 0.1% drew complaints.

The rate checks need at least 50 sent messages in the range. SES reviews an
account at a 5% bounce or 0.1% complaint rate, so the bounce warning comes
well before that.
