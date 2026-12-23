# Junta base.gs com ponto/calc.js (a mesma conta da tela) e gera PontoPlanilha.gs
import re, pathlib
aqui = pathlib.Path(__file__).parent
calc = (aqui / '../ponto/calc.js').read_text()
nomes = re.findall(r'^export (?:const|function) (\w+)', calc, re.M) + ['TOL_DIA']
corpo = re.sub(r'^export ', '', calc, flags=re.M).rstrip()
(aqui / 'PontoPlanilha.gs').write_text((aqui / 'base.gs').read_text() + 'const C = (() => {\n' + corpo + '\nreturn { ' + ', '.join(dict.fromkeys(nomes)) + ' };\n})();\n')
