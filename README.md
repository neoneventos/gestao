# Gestão Neon

Sistema de gestão da Neon Escola de Música (eventos e administrativo).

- **Site:** este repositório, publicado pelo GitHub Pages.
- **Login, banco e permissões:** Firebase (projeto `neon-gestao`, plano gratuito). As regras de acesso estão em `firestore.rules`.
- **Dados do Emusys:** sincronizados de hora em hora por Google Apps Script (código em `sincronizacao/`), só leitura.

Nenhuma senha, token ou chave secreta fica neste repositório. O `firebase-config.js` só identifica o projeto; quem protege os dados são o login e as regras do banco.
