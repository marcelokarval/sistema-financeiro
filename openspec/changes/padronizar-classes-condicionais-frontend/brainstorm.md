# Decisões — issue #11

O mandato já fixa escopo, aparência e semântica. O AGENTS já estabelece `cn()`, então não resta decisão de desenho. A reprodução na base mostrou seis ocorrências em seis identidades e 25 avisos. A causa é a ternária literal dentro do template em `className`, não o detector ou os dados. Compor os tokens fixos e a alternativa original como argumentos de `cn()` é mais direto que extrair uma abstração; não envolver o template intacto nem alterar o detector. Skill `brainstorming` invocada no DSH.
