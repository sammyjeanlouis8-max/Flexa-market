"""Read-only ASC build inspection; never prints credentials, never mutates store."""
import os,sys,time,base64,json,urllib.request,urllib.parse,urllib.error
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils
def b64(raw):return base64.urlsafe_b64encode(raw).rstrip(b'=').decode()
names=['ASC_KEY_ID','ASC_ISSUER_ID','ASC_KEY_P8']
if not all(os.environ.get(n) for n in names):
 print('BLOCKED: existing ASC credential set not accessible to this runner');sys.exit(3)
try:
 key=serialization.load_pem_private_key(os.environ['ASC_KEY_P8'].strip().replace('\\n','\n').encode(),password=None)
 now=int(time.time())
 header=b64(json.dumps({'alg':'ES256','kid':os.environ['ASC_KEY_ID'],'typ':'JWT'},separators=(',',':')).encode())
 payload=b64(json.dumps({'iss':os.environ['ASC_ISSUER_ID'],'iat':now,'exp':now+600,'aud':'appstoreconnect-v1'},separators=(',',':')).encode())
 body=f'{header}.{payload}'.encode()
 r,s=utils.decode_dss_signature(key.sign(body,ec.ECDSA(hashes.SHA256())))
 jwt=body.decode()+'.'+b64(r.to_bytes(32,'big')+s.to_bytes(32,'big'))
 query=urllib.parse.urlencode({'filter[app]':'6754947270','filter[version]':'147','fields[builds]':'version,processingState,uploadedDate,expired,expirationDate','limit':'20'})
 req=urllib.request.Request('https://api.appstoreconnect.apple.com/v1/builds?'+query,headers={'Authorization':'Bearer '+jwt},method='GET')
 with urllib.request.urlopen(req,timeout=30) as response:
  result=json.load(response)
 records=[{'id':x['id'],**{k:x.get('attributes',{}).get(k) for k in ('version','processingState','uploadedDate','expired','expirationDate')}} for x in result.get('data',[])]
 print(json.dumps({'buildNumber':'147','matches':records,'scope':'ASC build metadata only; not installed, not runtime or TestFlight tester availability'},indent=2))
 if not records:sys.exit(4)
except urllib.error.HTTPError as e:
 print('BLOCKED: ASC HTTP',e.code);sys.exit(3)
except Exception as e:
 print('BLOCKED: ASC inspection error',type(e).__name__);sys.exit(3)
