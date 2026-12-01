#!/usr/bin/env python3
"""Isolated official cn-quickstart LocalNet. No teardown or volume deletion."""
import json, os, pathlib, subprocess, sys, hashlib, urllib.request, urllib.error
ROOT=pathlib.Path(__file__).resolve().parent.parent
SOURCE=ROOT/'.tools/cn-quickstart/quickstart'
MODULE=SOURCE/'docker/modules/localnet'
LOCAL=ROOT/'.local/localnet'
LOCAL.mkdir(parents=True,exist_ok=True,mode=0o700)
PIN='2cf01ceff42ce32d26c692170e3253a2bfd48f12'
command=sys.argv[1] if len(sys.argv)>1 else 'status'
if command=='prepare':
 source=json.loads((SOURCE.parent/'.retainflow-source.json').read_text())
 if source['revision']!=PIN:raise SystemExit('Unexpected QuickStart source revision')
 for name,digest in source['files'].items():
  if hashlib.sha256((SOURCE.parent/name).read_bytes()).hexdigest()!=digest:raise SystemExit('Pinned source changed: '+name)
 env={**os.environ,'LOCALNET_DIR':str(MODULE),'IMAGE_TAG':'0.9.4','DOCKER_NETWORK':'retainflow-localnet','DB_PORT':'55440','PARTY_HINT':'retainflow-pilot-1'}
 args=['docker','compose','--project-name','retainflow-localnet','--env-file',str(MODULE/'compose.env'),'--env-file',str(MODULE/'env/common.env'),'-f',str(MODULE/'compose.yaml'),'-f',str(MODULE/'resource-constraints.yaml'),'--profile','sv','--profile','app-provider','--profile','app-user','config','--format','json']
 result=subprocess.run(args,cwd=SOURCE,env=env,capture_output=True,text=True,check=True)
 data=json.loads(result.stdout)
 public=[]
 for name,service in data['services'].items():
  service['container_name']='retainflow-localnet-'+name
  for port in service.get('ports',[]):
   port['host_ip']='127.0.0.1';port['published']=str(55440 if int(port['target'])==5432 else 20000+int(port['target']))
   public.append({'service':name,'host':'127.0.0.1','published':port['published'],'target':port['target']})
  if name in ['canton','splice']:
   heap_mb=1536 if name=='canton' else 1280
   service['mem_limit']=(2560 if name=='canton' else 2048)*1024*1024
   service['cpus']=3
   service.setdefault('environment',{})['_JAVA_OPTIONS']=f'-XX:+UseContainerSupport -XX:ActiveProcessorCount=3 -Xms128m -Xmx{heap_mb}m'
  elif name=='postgres':
   service['mem_limit']=536870912
   service['command']=['postgres','-c','max_connections=200','-c','shared_buffers=64MB','-c','work_mem=2MB']
   service.setdefault('environment',{})['POSTGRES_INITDB_ARGS']='--data-checksums'
   # The upstream entrypoint briefly runs a socket-only Postgres to create DBs.
   # Wait for the final TCP listener before Canton opens persistent connections.
   service['healthcheck']['test']=['CMD-SHELL','pg_isready -h 127.0.0.1 -U "$$POSTGRES_USER" -d postgres']
  elif name not in ['console']:service['mem_limit']=134217728
  if name in ['canton','splice']:
   adjusted=LOCAL/(name+'-app.conf')
   adjusted.write_text((MODULE/('conf/'+name+'/app.conf')).read_text().replace('max-connections = 32','max-connections = 8'))
   for volume in service.get('volumes',[]):
    if volume.get('target')=='/app/app.conf':volume['source']=str(adjusted)
  service['restart']='no'
 (LOCAL/'compose.json').write_text(json.dumps(data,indent=2)+'\n');os.chmod(LOCAL/'compose.json',0o600)
 proof=LOCAL/'topology-summary.json'
 proof.write_text(json.dumps({'source':'https://github.com/digital-asset/cn-quickstart','revision':PIN,'spliceVersion':'0.9.4','cantonVersion':'3.6.3','runtime':'official Docker LocalNet with reduced JVM heaps, three participants/validators','services':list(data['services']),'ports':public,'funds':'test only','started':False},indent=2)+'\n')
 print('Prepared isolated official LocalNet, loopback ports only; private resolved config not printed.')
elif command=='ready':
 failed=False
 for name,port in [('app-provider',23975),('app-user',22975)]:
  try:
   with urllib.request.urlopen(f'http://127.0.0.1:{port}/readyz',timeout=5) as response:
    status=response.status
  except urllib.error.HTTPError as error:
   status=error.code
  except (OSError,urllib.error.URLError):
   status=None
  print(f'{name}: {status if status is not None else "unreachable"}',flush=True)
  failed |= status!=200
 sys.exit(int(failed))
else:
 mapping={'up':['up','-d'],'up-core':['up','-d','postgres','canton','splice'],'status':['ps','-a'],'stop':['stop'],'restart':['restart'],'logs':['logs','--tail','60','canton','splice']}
 if command not in mapping:raise SystemExit('Use prepare, up, up-core, ready, status, stop, restart or logs; no destructive teardown is provided')
 subprocess.run(['docker','compose','--project-name','retainflow-localnet','-f',str(LOCAL/'compose.json'),'--profile','sv','--profile','app-provider','--profile','app-user',*mapping[command]],cwd=ROOT,check=True)
