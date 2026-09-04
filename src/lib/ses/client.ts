import { SESv2Client } from '@aws-sdk/client-sesv2'
import { SNSClient } from '@aws-sdk/client-sns'
import { prisma } from '@/lib/db/prisma'
import { decrypt } from '@/lib/crypto/aes'

export type AwsClients = { ses: SESv2Client; sns: SNSClient; region: string; source: 'organization' | 'environment' }

export async function getAwsClients(organizationId: string): Promise<AwsClients> {
  const cred = await prisma.awsCredential.findUnique({ where: { organizationId } })
  if (cred) {
    const credentials = { accessKeyId: cred.accessKeyId, secretAccessKey: decrypt(cred.secretEncrypted) }
    return { ses: new SESv2Client({ region: cred.region, credentials }), sns: new SNSClient({ region: cred.region, credentials }), region: cred.region, source: 'organization' }
  }
  const region = process.env.AWS_REGION
  if (!region) throw new Error('No AWS credentials configured for this organization and AWS_REGION is not set')
  return { ses: new SESv2Client({ region }), sns: new SNSClient({ region }), region, source: 'environment' }
}
