const recookMeal = (() => {
  function create({ recipes, node, isActive, onComplete, ingredientArt }) {
    const game = node("section", "recook-meal");
    const completed = new Set();

    function ingredientVisual(ingredient, preparation) {
      const sheet = ingredient.artExtra ? ingredientArt?.extra : ingredientArt?.[preparation];
      const index = ingredient.artIndex;
      if (!sheet || !Number.isInteger(index) || index < 0 || index >= (ingredient.artExtra ? 3 : 20)) {
        const emoji = node("span", "recook-ingredient-emoji", ingredient.emoji);
        emoji.setAttribute("aria-hidden", "true");
        return emoji;
      }
      const art = node("span", "recook-ingredient-art");
      art.setAttribute("aria-hidden", "true");
      art.style.backgroundImage = `url(${JSON.stringify(sheet)})`;
      if (ingredient.artExtra) {
        art.style.height = "1em";
        art.style.backgroundSize = "400% 200%";
        art.style.backgroundPosition = `${index * 100 / 3}% ${preparation === "prepared" ? 100 : 0}%`;
      } else if (preparation === "prepared") {
        art.style.height = "1em";
        art.style.backgroundSize = "5em 4em";
        art.style.backgroundPosition = `${-(index % 5)}em ${-Math.floor(index / 5)}em`;
      } else {
        art.style.backgroundSize = "5em 4em";
        art.style.backgroundPosition = `${-(index % 5)}em ${-Math.floor(index / 5)}em`;
        if (index >= 5) art.style.clipPath = "inset(6% 0 9% 0)";
      }
      return art;
    }

    function showRound(round) {
      const recipe = recipes[round];
      const panel = node("section", "recook-recipe");
      const baking = recipe.appliance === "oven";
      const selected = new Set();
      const ingredientButtons = [];
      let busy = false;
      let drag = null;
      let ignoreClick = false;

      const roundLabel = node("p", "recook-round", `${recipe.name || `Dish ${round + 1}`} · ${baking ? "Oven" : "Stovetop"}`);
      roundLabel.tabIndex = -1;
      const guide = node("p", "recook-guide", baking
        ? "Drag what went into this dish into the baking tin, or tap each ingredient."
        : "Drag what went into this meal into the pan, or tap each ingredient.");
      const stage = node("div", "recook-stage");
      const station = node("div", `recook-station ${baking ? "recook-oven" : "recook-pan"}`);
      station.setAttribute("role", "group");
      station.setAttribute("aria-label", baking ? "Baking tin" : "Frying pan");
      const steam = node("span", "recook-steam", "≋");
      steam.setAttribute("aria-hidden", "true");
      const dish = node("div", "recook-dish");
      const tray = node("div", "recook-ingredients");
      tray.setAttribute("aria-label", "Ingredients");

      const cookLabel = baking ? "Bake it!" : "Cook it!";
      const cook = node("button", "action recook-cook", cookLabel);
      cook.type = "button";
      cook.disabled = true;
      const feedback = node("p", "recook-feedback");
      feedback.setAttribute("role", "status");

      function syncIngredients(animateIndex = -1) {
        dish.replaceChildren();
        if (!selected.size) dish.append(node("span", "recook-drop-label", baking ? "Into the tin" : "Into the pan"));
        for (const index of selected) {
          const ingredient = recipe.ingredients[index];
          const chip = node("button", "recook-chip");
          chip.append(ingredientVisual(ingredient, "prepared"));
          chip.type = "button";
          chip.disabled = busy;
          chip.setAttribute("aria-label", `Remove ${ingredient.name}`);
          chip.title = `Remove ${ingredient.name}`;
          if (index === animateIndex) chip.classList.add("recook-landed");
          chip.addEventListener("click", () => {
            if (busy) return;
            selected.delete(index);
            feedback.textContent = "";
            syncIngredients();
            ingredientButtons[index].focus({ preventScroll: true });
          });
          dish.append(chip);
        }
        ingredientButtons.forEach((button, index) => { button.disabled = busy || selected.has(index); });
        cook.disabled = busy || selected.size === 0;
      }

      function addIngredient(index) {
        if (busy || selected.has(index) || !isActive()) return;
        selected.add(index);
        feedback.textContent = "";
        const wasFocused = document.activeElement === ingredientButtons[index];
        syncIngredients(index);
        if (wasFocused) {
          const next = ingredientButtons.find((button) => !button.disabled) || cook;
          next.focus({ preventScroll: true });
        }
      }

      function overStation(event) {
        const rect = station.getBoundingClientRect();
        return event.clientX >= rect.left && event.clientX <= rect.right
          && event.clientY >= rect.top && event.clientY <= rect.bottom;
      }

      function finishDrag(event, dropped) {
        if (drag?.pointerId !== event.pointerId) return;
        const { ghost, index } = drag;
        drag = null;
        ghost?.remove();
        station.classList.remove("recook-drop-ready");
        if (ghost && dropped && overStation(event)) addIngredient(index);
      }

      recipe.ingredients.forEach((ingredient, index) => {
        const button = node("button", "recook-ingredient");
        button.type = "button";
        button.append(ingredientVisual(ingredient, "whole"), node("span", "", ingredient.name));
        button.addEventListener("click", (event) => {
          if (!ignoreClick || event.detail === 0) addIngredient(index);
        });
        button.addEventListener("pointerdown", (event) => {
          if (busy || drag || event.button !== 0) return;
          ignoreClick = false;
          drag = { index, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
          button.setPointerCapture(event.pointerId);
        });
        button.addEventListener("pointermove", (event) => {
          if (drag?.pointerId !== event.pointerId) return;
          if (!drag.ghost) {
            if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 8) return;
            ignoreClick = true;
            drag.ghost = node("span", "recook-drag-ingredient");
            drag.ghost.append(ingredientVisual(ingredient, "whole"));
            drag.ghost.setAttribute("aria-hidden", "true");
            stage.append(drag.ghost);
          }
          const rect = stage.getBoundingClientRect();
          drag.ghost.style.left = `${event.clientX - rect.left}px`;
          drag.ghost.style.top = `${event.clientY - rect.top}px`;
          station.classList.toggle("recook-drop-ready", overStation(event));
        });
        button.addEventListener("pointerup", (event) => finishDrag(event, true));
        button.addEventListener("pointercancel", (event) => finishDrag(event, false));
        button.addEventListener("lostpointercapture", (event) => finishDrag(event, false));
        ingredientButtons.push(button);
        tray.append(button);
      });

      cook.addEventListener("click", async () => {
        if (busy || !selected.size) return;
        busy = true;
        syncIngredients();
        cook.textContent = baking ? "Baking…" : "Cooking…";
        feedback.textContent = "";
        station.classList.add("recook-cooking");
        await new Promise((resolve) => setTimeout(resolve, 1000));
        station.classList.remove("recook-cooking");
        if (!isActive()) return;
        const correct = recipe.ingredients.every((ingredient, index) => ingredient.used === selected.has(index));
        if (!correct) {
          busy = false;
          syncIngredients();
          cook.textContent = cookLabel;
          feedback.textContent = "Something’s a little off. Swap a few ingredients and try again ♡";
          cook.focus({ preventScroll: true });
          return;
        }
        station.classList.add("recook-done");
        feedback.classList.add("recook-success");
        feedback.textContent = recipe.name ? `You got it! ${recipe.name} is ready! 🎉` : "You got every ingredient! 🎉";
        completed.add(round);
        const overlay = node("div", "recook-win-overlay");
        overlay.append(
          node("strong", "recook-win-heading", "You did it! ✨"),
          node("p", "recook-win-message", recipe.name ? `${recipe.name} is ready!` : "You got every ingredient!"),
        );
        if (completed.size === recipes.length) {
          const next = node("button", "action recook-win-open", "Open day 13");
          next.type = "button";
          next.addEventListener("click", onComplete);
          overlay.append(next);
          stage.append(overlay);
          next.focus({ preventScroll: true });
        } else {
          overlay.append(node("p", "recook-win-message", "One dish to go!"));
          stage.append(overlay);
        }
        cook.remove();
      });

      station.append(steam, dish);
      stage.append(feedback, station, tray);
      panel.append(roundLabel, guide, stage);
      if (recipe.photoUrl) {
        const hint = node("button", "recook-hint", "Click here if you’re lame and need some hints");
        hint.type = "button";
        hint.setAttribute("aria-expanded", "false");
        const photo = node("img", "recook-photo");
        photo.hidden = true;
        photo.alt = recipe.photoAlt || "Photo clue for the dish";
        photo.addEventListener("error", () => {
          photo.hidden = true;
          hint.disabled = true;
          hint.textContent = "The hint photo couldn’t load";
        });
        hint.addEventListener("click", () => {
          const show = photo.hidden;
          if (show && !photo.src) photo.src = recipe.photoUrl;
          photo.hidden = !show;
          hint.setAttribute("aria-expanded", String(show));
          hint.textContent = show ? "Hide the hint 🙈" : "Click here if you’re lame and need some hints";
        });
        panel.append(hint, photo);
      }
      panel.append(cook);
      game.append(panel);
      syncIngredients();
    }

    recipes.forEach((_, index) => showRound(index));
    return game;
  }

  return { create };
})();
