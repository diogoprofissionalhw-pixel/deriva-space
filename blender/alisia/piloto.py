import time; T=time.time()
from ilha import *
limpa()
o=ilha('gigante_a',11,55,95,rios=[([(-14,12),(-4,4),(8,-4),(16,-22),(20,-48),(24,-80)],6.5)])
print([tris(x) for x in o], time.time()-T)
bpy.ops.wm.save_as_mainfile(filepath=SAIDA+'/piloto.blend')
foto('p1',(60,-150,10),(0,0,-22)); foto('p2',(45,-60,32),(0,0,0)); print(time.time()-T)
exporta('piloto',o)
