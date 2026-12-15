# Carregado pelos demais scripts: vai para a raiz e resolve o projeto Compose deste checkout.
# A fonte é o próprio Compose: ambiente do shell, depois .env, depois o nome em compose.yaml.
cd "$(dirname "${BASH_SOURCE[0]}")/.."
project="$(docker compose config | sed -n 's/^name: //p')"

# Em um worktree, .git é arquivo. Sem nome próprio, ele derrubaria ou apagaria o ambiente do clone principal.
if [ -f .git ] && [ "$project" = catraca ]; then
  echo "Worktree sem projeto Compose próprio. Crie .env com COMPOSE_PROJECT_NAME e CATRACA_PORT (ver .env.example)." >&2
  exit 2
fi

web_url() { echo "http://localhost:$(docker compose port web 80 | sed 's/.*://')"; }
