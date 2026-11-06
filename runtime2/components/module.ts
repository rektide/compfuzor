import { Context, Effect, Layer } from "effect";
import { type Extension, runtimeIdentity } from "../host/contract.ts";
import { fault } from "../core/fault.ts";
import { within } from "../core/binding.ts";
import { Repository, repositoryLayer } from "./repository.ts";
import { ImageTarget } from "../images/target.ts";
import { buildComponent, composeImage, lookupProfile, planComponents } from "./programs.ts";

/** Independently authored consumer of the host contract; no examples or CLI imports. */
export const extension: Extension = {
  id: "components/offline-image",
  runtime: runtimeIdentity,
  requires: ["native-program/v2", "config-candidates/v1", "material-package/v1"],
  register: ({ catalog, binding }) =>
    Effect.gen(function* () {
      if (!binding.workload)
        return yield* fault(
          "components",
          "workload-required",
          "Bind a project workload separately from the staging and offline image targets",
        );
      const repository = yield* Layer.build(repositoryLayer(binding.workload.root));
      const config = yield* Effect.provideContext(Repository, repository);
      const image = Layer.succeed(ImageTarget, {
        id: `${binding.workload.id}/image`,
        root: within(binding.target.root, config.project.image.directory),
        audience: config.project.image.audience,
        account: config.project.image.account,
        architecture: `${process.platform}/${process.arch}`,
      });
      const services = repository.pipe(Context.merge(yield* Layer.build(image)));
      catalog
        .add(planComponents, repository)
        .add(lookupProfile, repository)
        .add(buildComponent)
        .add(composeImage, services);
      return {
        members: [
          {
            id: "components.plan",
            operation: planComponents.id,
            input: [],
            collection: "inspect",
            route: ["components", "plan"],
            rank: 0,
            automatic: false,
          },
          {
            id: "components.image",
            operation: composeImage.id,
            input: [],
            collection: "build",
            route: ["components", "image"],
            rank: 10,
            automatic: false,
          },
        ],
      };
    }),
};
